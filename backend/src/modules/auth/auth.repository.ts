import { prisma } from "../../infrastructure/prisma/prisma.client";

export class AuthRepository {
  findUserByEmail(emailId: string) {
    return prisma.user.findUnique({
      where: { emailId: emailId.toLowerCase() },
      include: {
        roles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
        memberships: {
          include: { organization: true },
        },
        schoolCreatorProfile: true,
        organization: true,
        school: true,
      },
    });
  }

  findUserById(id: number) {
    return prisma.user.findUnique({
      where: { id },
      include: {
        roles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
        memberships: {
          include: { organization: true },
        },
        schoolCreatorProfile: true,
        organization: true,
        school: true,
      },
    });
  }

  createSession(data: {
    userId: number;
    familyId: string;
    refreshTokenHash: string;
    expiresAt: Date;
  }) {
    return prisma.session.create({ data });
  }

  findSessionById(id: number) {
    return prisma.session.findUnique({ where: { id } });
  }

  revokeSession(id: number) {
    return prisma.session.update({
      where: { id },
      data: { isRevoked: true },
    });
  }

  revokeAllUserSessions(userId: number) {
    return prisma.session.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true },
    });
  }
}

export const authRepository = new AuthRepository();
