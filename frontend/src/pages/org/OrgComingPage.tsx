import { Link } from "react-router-dom";
import { PageMessage, PageTitle, PortalButton } from "@/components/portal/portal-kit";
import { useOrgScope } from "@/lib/org-scope";

/** Stands in for a comparison page until it is built, and points to where the data is today. */
export function OrgComingPage({ title }: { title: string }) {
  const { schoolId, schoolName, link } = useOrgScope();
  return (
    <div className="grid gap-5">
      <PageTitle title={title} summary={schoolName ?? "All schools"} />
      <PageMessage
        title={`The ${title.toLowerCase()} page is being built`}
        text={schoolName ? `Until then, open ${schoolName} to see its ${title.toLowerCase()}.` : `Until then, open a school to see its ${title.toLowerCase()}.`}
        action={
          <PortalButton main nativeButton={false} render={<Link to={link(schoolId ? `/org/schools/${schoolId}` : "/org/schools")} />}>
            {schoolName ? "Open school" : "See all schools"}
          </PortalButton>
        }
      />
    </div>
  );
}
