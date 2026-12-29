import { classAndSection } from "../../common/class-name";
import type { Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma";
import {
  asyncHandler,
  authenticate,
  requirePermission,
  requireModule,
  sendSuccess,
  AppError,
} from "../../common";
import { prisma } from "../../infrastructure/prisma/prisma.client";
import { assertSchoolAccess } from "../../common/schoolAccess";

/**
 * Library: a catalogue of titles (LibraryItem), each with physical copies
 * (LibraryCopy, identified by accession number). Students and staff (teachers and
 * non-teaching staff) borrow copies. Loan length and the number of books a borrower
 * may hold come from LibrarySettings. No fines.
 */

type Tx = Prisma.TransactionClient;

const COPY_STATUSES = ["AVAILABLE", "ISSUED", "LOST", "DAMAGED", "WITHDRAWN"] as const;
const CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR", "DAMAGED"] as const;
const DAY = 86_400_000;

function schoolIdOf(req: Request) {
  const n = Number(req.query.schoolId ?? req.body?.schoolId);
  if (!Number.isInteger(n) || n <= 0) throw new AppError("schoolId required", 400);
  return n;
}

const DEFAULT_SETTINGS = { studentLoanDays: 14, staffLoanDays: 30, studentMaxBooks: 2, staffMaxBooks: 5 };

async function settingsFor(schoolId: number, tx: Tx | typeof prisma = prisma) {
  const s = await tx.librarySettings.findUnique({ where: { schoolId } });
  return s ?? { ...DEFAULT_SETTINGS, schoolId };
}

/** Keep the cheap counters on LibraryItem in step with its copies. */
async function syncItemCounts(tx: Tx, itemId: number) {
  const [copies, available] = await Promise.all([
    tx.libraryCopy.count({ where: { itemId, status: { notIn: ["WITHDRAWN", "LOST"] } } }),
    tx.libraryCopy.count({ where: { itemId, status: "AVAILABLE" } }),
  ]);
  await tx.libraryItem.update({ where: { id: itemId }, data: { copies, available } });
}

/** Next `count` free accession numbers of the form ACC-000123, unique per school. */
async function nextAccessions(tx: Tx, schoolId: number, count: number) {
  const rows = await tx.libraryCopy.findMany({
    where: { schoolId, accessionNumber: { startsWith: "ACC-" } },
    select: { accessionNumber: true },
  });
  let max = 0;
  for (const r of rows) {
    const n = Number(r.accessionNumber.slice(4));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return Array.from({ length: count }, (_, i) => `ACC-${String(max + i + 1).padStart(6, "0")}`);
}

async function createCopies(tx: Tx, schoolId: number, itemId: number, count: number, given?: string[]) {
  const wanted = (given ?? []).map((a) => a.trim()).filter(Boolean);
  if (new Set(wanted).size !== wanted.length) throw new AppError("Duplicate accession numbers", 400);
  if (wanted.length) {
    const clash = await tx.libraryCopy.findFirst({
      where: { schoolId, accessionNumber: { in: wanted } },
      select: { accessionNumber: true },
    });
    if (clash) throw new AppError(`Accession number ${clash.accessionNumber} is already used`, 409);
  }
  const auto = count > wanted.length ? await nextAccessions(tx, schoolId, count - wanted.length) : [];
  const all = [...wanted, ...auto];
  await tx.libraryCopy.createMany({
    data: all.map((accessionNumber) => ({ schoolId, itemId, accessionNumber })),
  });
  return all;
}

const borrowerInclude = {
  studentEnrollment: {
    select: {
      id: true,
      rollNumber: true,
      student: { select: { id: true, firstName: true, lastName: true } },
      class: { select: { className: true } },
      section: { select: { sectionName: true } },
    },
  },
  borrowerUser: {
    select: {
      id: true,
      emailId: true,
      teacher: { select: { firstName: true, lastName: true, designation: true } },
      staff: { select: { firstName: true, lastName: true, designation: true } },
    },
  },
} satisfies Prisma.LibraryIssueInclude;

type LoanRow = Prisma.LibraryIssueGetPayload<{
  include: typeof borrowerInclude & { item: true; copy: true };
}>;

/** Flatten a loan for the UI: one borrower name whatever the borrower type. */
export function presentLoan(l: LoanRow) {
  const person = l.borrowerUser?.teacher ?? l.borrowerUser?.staff ?? null;
  const st = l.studentEnrollment;
  const borrowerName = st
    ? `${st.student.firstName} ${st.student.lastName}`
    : person
      ? `${person.firstName} ${person.lastName}`
      : (l.borrowerUser?.emailId ?? "—");
  const borrowerDetail = st
    ? `${classAndSection(st.class.className, st.section.sectionName)} · Roll ${st.rollNumber}`
    : (person?.designation ?? "Staff");
  const now = Date.now();
  return {
    id: l.id,
    itemId: l.itemId,
    title: l.item.title,
    author: l.item.author,
    accessionNumber: l.copy?.accessionNumber ?? null,
    copyId: l.copyId,
    borrowerType: l.borrowerType,
    borrowerName,
    borrowerDetail,
    studentEnrollmentId: l.studentEnrollmentId,
    borrowerUserId: l.borrowerUserId,
    issuedAt: l.issuedAt,
    dueAt: l.dueAt,
    returnedAt: l.returnedAt,
    returnCondition: l.returnCondition,
    overdue: !l.returnedAt && l.dueAt.getTime() < now,
    overdueDays: !l.returnedAt ? Math.max(0, Math.floor((now - l.dueAt.getTime()) / DAY)) : 0,
  };
}

export const loanInclude = { ...borrowerInclude, item: true, copy: true } satisfies Prisma.LibraryIssueInclude;

const itemBody = z.object({
  title: z.string().trim().min(1),
  isbn: z.string().trim().optional().nullable(),
  author: z.string().trim().optional().nullable(),
  publisher: z.string().trim().optional().nullable(),
  edition: z.string().trim().optional().nullable(),
  category: z.string().trim().optional().nullable(),
  language: z.string().trim().optional().nullable(),
  shelfLocation: z.string().trim().optional().nullable(),
});

class LibraryController {
  summary = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const [titles, byStatus, overdue, activeLoans] = await Promise.all([
      prisma.libraryItem.count({ where: { schoolId } }),
      prisma.libraryCopy.groupBy({ by: ["status"], where: { schoolId }, _count: { _all: true } }),
      prisma.libraryIssue.count({
        where: { item: { schoolId }, returnedAt: null, dueAt: { lt: new Date() } },
      }),
      prisma.libraryIssue.count({ where: { item: { schoolId }, returnedAt: null } }),
    ]);
    const status = Object.fromEntries(COPY_STATUSES.map((s) => [s, 0])) as Record<string, number>;
    for (const g of byStatus) status[g.status] = g._count._all;
    return sendSuccess(
      res,
      {
        titles,
        copies: status.AVAILABLE + status.ISSUED + status.DAMAGED,
        available: status.AVAILABLE,
        issued: status.ISSUED,
        lost: status.LOST,
        damaged: status.DAMAGED,
        withdrawn: status.WITHDRAWN,
        activeLoans,
        overdue,
      },
      "Library summary",
    );
  };

  items = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const q = String(req.query.q ?? "").trim();
    const category = String(req.query.category ?? "").trim();
    const where: Prisma.LibraryItemWhereInput = { schoolId };
    if (category) where.category = category;
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { author: { contains: q, mode: "insensitive" } },
        { isbn: { contains: q, mode: "insensitive" } },
        { copiesList: { some: { accessionNumber: { contains: q, mode: "insensitive" } } } },
      ];
    }
    const [data, categories] = await Promise.all([
      prisma.libraryItem.findMany({
        where,
        orderBy: { title: "asc" },
        include: { _count: { select: { issues: { where: { returnedAt: null } } } } },
      }),
      prisma.libraryItem.findMany({
        where: { schoolId, category: { not: null } },
        distinct: ["category"],
        select: { category: true },
        orderBy: { category: "asc" },
      }),
    ]);
    return sendSuccess(
      res,
      {
        items: data.map(({ _count, ...i }) => ({ ...i, onLoan: _count.issues })),
        categories: categories.map((c) => c.category).filter(Boolean),
      },
      "Catalogue",
    );
  };

  item = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const item = await prisma.libraryItem.findUnique({
      where: { id },
      include: { copiesList: { orderBy: { accessionNumber: "asc" } } },
    });
    if (!item) throw new AppError("Book not found", 404);
    await assertSchoolAccess(req.user!, item.schoolId);
    const loans = await prisma.libraryIssue.findMany({
      where: { itemId: id },
      include: loanInclude,
      orderBy: { issuedAt: "desc" },
      take: 50,
    });
    return sendSuccess(res, { ...item, loans: loans.map(presentLoan) }, "Book");
  };

  createItem = async (req: Request, res: Response) => {
    const body = itemBody
      .extend({
        schoolId: z.number().int().positive(),
        copies: z.number().int().min(0).max(500).default(1),
        accessionNumbers: z.array(z.string()).optional(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const { schoolId, copies, accessionNumbers, ...meta } = body;
    const count = Math.max(copies, accessionNumbers?.length ?? 0);
    const data = await prisma.$transaction(async (tx) => {
      const item = await tx.libraryItem.create({ data: { ...meta, schoolId, copies: 0, available: 0 } });
      if (count > 0) await createCopies(tx, schoolId, item.id, count, accessionNumbers);
      await syncItemCounts(tx, item.id);
      return tx.libraryItem.findUnique({ where: { id: item.id }, include: { copiesList: true } });
    });
    return sendSuccess(res, data, "Book added", 201);
  };

  updateItem = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const body = itemBody.partial().parse(req.body);
    const item = await prisma.libraryItem.findUnique({ where: { id } });
    if (!item) throw new AppError("Book not found", 404);
    await assertSchoolAccess(req.user!, item.schoolId);
    const data = await prisma.libraryItem.update({ where: { id }, data: body });
    return sendSuccess(res, data, "Book updated");
  };

  deleteItem = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const item = await prisma.libraryItem.findUnique({ where: { id } });
    if (!item) throw new AppError("Book not found", 404);
    await assertSchoolAccess(req.user!, item.schoolId);
    const open = await prisma.libraryIssue.count({ where: { itemId: id, returnedAt: null } });
    if (open) throw new AppError("Copies of this book are on loan. Return them first.", 409);
    await prisma.libraryItem.delete({ where: { id } });
    return sendSuccess(res, { id }, "Book removed");
  };

  addCopies = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const body = z
      .object({
        count: z.number().int().min(1).max(500).default(1),
        accessionNumbers: z.array(z.string()).optional(),
      })
      .parse(req.body);
    const item = await prisma.libraryItem.findUnique({ where: { id } });
    if (!item) throw new AppError("Book not found", 404);
    await assertSchoolAccess(req.user!, item.schoolId);
    const count = Math.max(body.count, body.accessionNumbers?.length ?? 0);
    const created = await prisma.$transaction(async (tx) => {
      const nums = await createCopies(tx, item.schoolId, id, count, body.accessionNumbers);
      await syncItemCounts(tx, id);
      return nums;
    });
    return sendSuccess(res, { accessionNumbers: created }, "Copies added", 201);
  };

  updateCopy = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const body = z
      .object({
        status: z.enum(["AVAILABLE", "LOST", "DAMAGED", "WITHDRAWN"]).optional(),
        condition: z.enum(CONDITIONS).optional(),
        notes: z.string().optional().nullable(),
      })
      .parse(req.body);
    const copy = await prisma.libraryCopy.findUnique({ where: { id } });
    if (!copy) throw new AppError("Copy not found", 404);
    await assertSchoolAccess(req.user!, copy.schoolId);
    if (copy.status === "ISSUED" && body.status && body.status !== "LOST") {
      throw new AppError("This copy is on loan. Return it first.", 409);
    }
    const data = await prisma.$transaction(async (tx) => {
      if (copy.status === "ISSUED" && body.status === "LOST") {
        // The borrower lost it: close the open loan.
        await tx.libraryIssue.updateMany({
          where: { copyId: id, returnedAt: null },
          data: { returnedAt: new Date(), returnCondition: "LOST" },
        });
      }
      const updated = await tx.libraryCopy.update({ where: { id }, data: body });
      await syncItemCounts(tx, copy.itemId);
      return updated;
    });
    return sendSuccess(res, data, "Copy updated");
  };

  lookupCopy = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const accession = String(req.query.accession ?? "").trim();
    if (!accession) throw new AppError("accession required", 400);
    const copy = await prisma.libraryCopy.findFirst({
      where: { schoolId, accessionNumber: { equals: accession, mode: "insensitive" } },
      include: { item: true },
    });
    if (!copy) throw new AppError("No copy with that accession number", 404);
    const open = await prisma.libraryIssue.findFirst({
      where: { copyId: copy.id, returnedAt: null },
      include: loanInclude,
    });
    return sendSuccess(res, { copy, loan: open ? presentLoan(open) : null }, "Copy");
  };

  /** Students (enrolled in the year) and staff logins, for the issue desk. */
  borrowers = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const q = String(req.query.q ?? "").trim();
    const academicYearId = Number(req.query.academicYearId) || undefined;
    if (q.length < 2) return sendSuccess(res, [], "Borrowers");
    const name = (f: "firstName" | "lastName") => ({ [f]: { contains: q, mode: "insensitive" as const } });
    const [enrollments, teachers, staff] = await Promise.all([
      prisma.studentEnrollment.findMany({
        where: {
          schoolId,
          status: "ACTIVE",
          // A place prepared for next year must not list the child twice.
          ...(academicYearId ? { academicYearId } : { academicYear: { startDate: { lte: new Date() } } }),
          OR: [
            { student: name("firstName") },
            { student: name("lastName") },
            { rollNumber: { contains: q, mode: "insensitive" } },
          ],
        },
        include: {
          student: { select: { firstName: true, lastName: true } },
          class: { select: { className: true } },
          section: { select: { sectionName: true } },
        },
        take: 15,
      }),
      prisma.teacher.findMany({
        where: { schoolId, OR: [name("firstName"), name("lastName")] },
        select: { userId: true, firstName: true, lastName: true, designation: true },
        take: 10,
      }),
      prisma.staff.findMany({
        where: { schoolId, OR: [name("firstName"), name("lastName")] },
        select: { userId: true, firstName: true, lastName: true, designation: true },
        take: 10,
      }),
    ]);
    const data = [
      ...enrollments.map((e) => ({
        borrowerType: "STUDENT" as const,
        studentEnrollmentId: e.id,
        name: `${e.student.firstName} ${e.student.lastName}`,
        detail: `${classAndSection(e.class.className, e.section.sectionName)} · Roll ${e.rollNumber}`,
      })),
      ...[...teachers, ...staff].map((p) => ({
        borrowerType: "STAFF" as const,
        borrowerUserId: p.userId,
        name: `${p.firstName} ${p.lastName}`,
        detail: p.designation,
      })),
    ];
    return sendSuccess(res, data, "Borrowers");
  };

  issue = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        accessionNumber: z.string().trim().optional(),
        copyId: z.number().int().positive().optional(),
        itemId: z.number().int().positive().optional(),
        borrowerType: z.enum(["STUDENT", "STAFF"]),
        studentEnrollmentId: z.number().int().positive().optional(),
        borrowerUserId: z.number().int().positive().optional(),
        days: z.number().int().min(1).max(365).optional(),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const { schoolId } = body;

    // Borrower
    if (body.borrowerType === "STUDENT") {
      if (!body.studentEnrollmentId) throw new AppError("Choose a student", 400);
      const e = await prisma.studentEnrollment.findFirst({
        where: { id: body.studentEnrollmentId, schoolId, status: "ACTIVE" },
      });
      if (!e) throw new AppError("Student enrollment not found", 404);
    } else {
      if (!body.borrowerUserId) throw new AppError("Choose a staff member", 400);
      const [t, s] = await Promise.all([
        prisma.teacher.findFirst({ where: { userId: body.borrowerUserId, schoolId } }),
        prisma.staff.findFirst({ where: { userId: body.borrowerUserId, schoolId } }),
      ]);
      if (!t && !s) throw new AppError("Staff member not found in this school", 404);
    }

    const settings = await settingsFor(schoolId);
    const isStudent = body.borrowerType === "STUDENT";
    const max = isStudent ? settings.studentMaxBooks : settings.staffMaxBooks;
    const holding = await prisma.libraryIssue.count({
      where: isStudent
        ? { studentEnrollmentId: body.studentEnrollmentId, returnedAt: null }
        : { borrowerUserId: body.borrowerUserId, returnedAt: null },
    });
    if (holding >= max) {
      throw new AppError(`This borrower already has ${holding} book(s); the limit is ${max}.`, 409);
    }
    const days = body.days ?? (isStudent ? settings.studentLoanDays : settings.staffLoanDays);

    const data = await prisma.$transaction(async (tx) => {
      let copy;
      if (body.copyId || body.accessionNumber) {
        copy = await tx.libraryCopy.findFirst({
          where: body.copyId
            ? { id: body.copyId, schoolId }
            : { schoolId, accessionNumber: { equals: body.accessionNumber!, mode: "insensitive" } },
        });
        if (!copy) throw new AppError("No copy with that accession number", 404);
        if (copy.status !== "AVAILABLE") throw new AppError(`This copy is ${copy.status.toLowerCase()}`, 409);
      } else if (body.itemId) {
        copy = await tx.libraryCopy.findFirst({
          where: { itemId: body.itemId, schoolId, status: "AVAILABLE" },
          orderBy: { accessionNumber: "asc" },
        });
        if (!copy) throw new AppError("No copies of this book are available", 409);
      } else {
        throw new AppError("Give an accession number or choose a book", 400);
      }
      // Guard against a concurrent issue of the same copy.
      const claimed = await tx.libraryCopy.updateMany({
        where: { id: copy.id, status: "AVAILABLE" },
        data: { status: "ISSUED" },
      });
      if (claimed.count !== 1) throw new AppError("This copy was just issued to someone else", 409);
      const loan = await tx.libraryIssue.create({
        data: {
          itemId: copy.itemId,
          copyId: copy.id,
          borrowerType: body.borrowerType,
          studentEnrollmentId: isStudent ? body.studentEnrollmentId : null,
          borrowerUserId: isStudent ? null : body.borrowerUserId,
          issuedById: req.user!.id,
          dueAt: new Date(Date.now() + days * DAY),
        },
        include: loanInclude,
      });
      await syncItemCounts(tx, copy.itemId);
      return presentLoan(loan);
    });
    return sendSuccess(res, data, "Issued", 201);
  };

  returnLoan = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const body = z
      .object({ condition: z.enum([...CONDITIONS, "LOST"]).default("GOOD") })
      .parse(req.body ?? {});
    const loan = await prisma.libraryIssue.findUnique({ where: { id }, include: { item: true } });
    if (!loan) throw new AppError("Loan not found", 404);
    await assertSchoolAccess(req.user!, loan.item.schoolId);
    if (loan.returnedAt) throw new AppError("Already returned", 409);
    const data = await prisma.$transaction(async (tx) => {
      if (loan.copyId) {
        const status = body.condition === "LOST" ? "LOST" : body.condition === "DAMAGED" ? "DAMAGED" : "AVAILABLE";
        await tx.libraryCopy.update({
          where: { id: loan.copyId },
          data: { status, ...(body.condition !== "LOST" ? { condition: body.condition } : {}) },
        });
      }
      const updated = await tx.libraryIssue.update({
        where: { id },
        data: { returnedAt: new Date(), returnCondition: body.condition },
        include: loanInclude,
      });
      if (loan.copyId) await syncItemCounts(tx, loan.itemId);
      else await tx.libraryItem.update({ where: { id: loan.itemId }, data: { available: { increment: 1 } } });
      return presentLoan(updated);
    });
    return sendSuccess(res, data, "Returned");
  };

  renew = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const body = z.object({ days: z.number().int().min(1).max(365).optional() }).parse(req.body ?? {});
    const loan = await prisma.libraryIssue.findUnique({ where: { id }, include: { item: true } });
    if (!loan) throw new AppError("Loan not found", 404);
    await assertSchoolAccess(req.user!, loan.item.schoolId);
    if (loan.returnedAt) throw new AppError("Already returned", 409);
    const s = await settingsFor(loan.item.schoolId);
    const days = body.days ?? (loan.borrowerType === "STUDENT" ? s.studentLoanDays : s.staffLoanDays);
    const from = Math.max(Date.now(), loan.dueAt.getTime());
    const updated = await prisma.libraryIssue.update({
      where: { id },
      data: { dueAt: new Date(from + days * DAY) },
      include: loanInclude,
    });
    return sendSuccess(res, presentLoan(updated), "Renewed");
  };

  loans = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    const status = String(req.query.status ?? "active");
    const type = String(req.query.borrowerType ?? "");
    const q = String(req.query.q ?? "").trim();
    const where: Prisma.LibraryIssueWhereInput = { item: { schoolId } };
    if (status === "active") where.returnedAt = null;
    if (status === "overdue") Object.assign(where, { returnedAt: null, dueAt: { lt: new Date() } });
    if (status === "returned") where.returnedAt = { not: null };
    if (type === "STUDENT" || type === "STAFF") where.borrowerType = type;
    if (q) {
      const c = { contains: q, mode: "insensitive" as const };
      where.OR = [
        { item: { title: c } },
        { copy: { accessionNumber: c } },
        { studentEnrollment: { student: { OR: [{ firstName: c }, { lastName: c }] } } },
        { borrowerUser: { teacher: { OR: [{ firstName: c }, { lastName: c }] } } },
        { borrowerUser: { staff: { OR: [{ firstName: c }, { lastName: c }] } } },
      ];
    }
    const data = await prisma.libraryIssue.findMany({
      where,
      include: loanInclude,
      orderBy: status === "returned" ? { returnedAt: "desc" } : { dueAt: "asc" },
      take: 300,
    });
    return sendSuccess(res, data.map(presentLoan), "Loans");
  };

  getSettings = async (req: Request, res: Response) => {
    const schoolId = schoolIdOf(req);
    await assertSchoolAccess(req.user!, schoolId);
    return sendSuccess(res, await settingsFor(schoolId), "Library settings");
  };

  putSettings = async (req: Request, res: Response) => {
    const body = z
      .object({
        schoolId: z.number().int().positive(),
        studentLoanDays: z.number().int().min(1).max(365),
        staffLoanDays: z.number().int().min(1).max(365),
        studentMaxBooks: z.number().int().min(1).max(50),
        staffMaxBooks: z.number().int().min(1).max(50),
      })
      .parse(req.body);
    await assertSchoolAccess(req.user!, body.schoolId);
    const { schoolId, ...rest } = body;
    const data = await prisma.librarySettings.upsert({
      where: { schoolId },
      create: { schoolId, ...rest },
      update: rest,
    });
    return sendSuccess(res, data, "Library settings saved");
  };
}

const c = new LibraryController();
const router = Router();
const l = [authenticate, requireModule("LIBRARY")] as const;
const read = requirePermission("school.library.read");
const manage = requirePermission("school.library.manage");

router.get("/summary", ...l, read, asyncHandler(c.summary));
router.get("/items", ...l, read, asyncHandler(c.items));
router.get("/items/:id", ...l, read, asyncHandler(c.item));
router.post("/items", ...l, manage, asyncHandler(c.createItem));
router.patch("/items/:id", ...l, manage, asyncHandler(c.updateItem));
router.delete("/items/:id", ...l, manage, asyncHandler(c.deleteItem));
router.post("/items/:id/copies", ...l, manage, asyncHandler(c.addCopies));
router.patch("/copies/:id", ...l, manage, asyncHandler(c.updateCopy));
router.get("/copies/lookup", ...l, read, asyncHandler(c.lookupCopy));
router.get("/borrowers", ...l, manage, asyncHandler(c.borrowers));
router.post("/issue", ...l, manage, asyncHandler(c.issue));
router.get("/issues", ...l, read, asyncHandler(c.loans));
router.post("/issues/:id/return", ...l, manage, asyncHandler(c.returnLoan));
router.post("/issues/:id/renew", ...l, manage, asyncHandler(c.renew));
router.get("/settings", ...l, read, asyncHandler(c.getSettings));
router.put("/settings", ...l, manage, asyncHandler(c.putSettings));

export const libraryRoutes = router;
