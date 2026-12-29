import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Bell, Inbox } from "lucide-react";
import { apiGet, apiPatch } from "@/lib/api";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { PageEmpty } from "@/components/page-empty";
import { portalOf } from "@/lib/access";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { notificationLink } from "@/lib/notification-link";

type Note = {
  id: number;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: string;
};

export function NotificationInbox() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Note[]>([]);

  async function load() {
    try {
      setItems(await apiGet<Note[]>("/notices/inbox"));
    } catch {
      setItems([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function openNote(n: Note) {
    if (!n.isRead) void apiPatch(`/notices/inbox/${n.id}/read`, {}).then(load, load);
    const to = notificationLink(n.type, portalOf(user), pathname);
    if (!to) return;
    setOpen(false);
    navigate(to);
  }

  const unread = items.filter((n) => !n.isRead).length;

  return (
    <Popover open={open} onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon" className="relative" />}
        aria-label={unread ? t("app.inboxNew", { count: unread }) : t("app.inbox")}
      >
        <Bell />
        {unread ? (
          <span aria-hidden="true" className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-destructive text-xs font-medium text-destructive-foreground">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <div className="border-b px-3 py-2 text-sm font-medium">{t("app.inbox")}</div>
        <div className="max-h-80 overflow-auto">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              className="block w-full border-b px-3 py-2 text-left text-sm hover:bg-muted"
              onClick={() => openNote(n)}
            >
              <p className={n.isRead ? "text-muted-foreground" : "font-medium"}>{n.title}</p>
              <p className="line-clamp-2 text-xs text-muted-foreground">{n.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">{formatDate(n.createdAt)}</p>
            </button>
          ))}
          {!items.length ? (
            <div className="p-3">
              <PageEmpty icon={Inbox} title={t("empty.inbox")} />
            </div>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
