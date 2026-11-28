import type { Metadata } from "next";
import { AdminComments } from "@/components/AdminComments";

export const metadata: Metadata = {
  title: "Комментарии — управление",
  robots: { index: false, follow: false },
};

export default function AdminCommentsPage() {
  const configured = Boolean(process.env.COMMENTS_ADMIN_KEY?.trim());
  return <AdminComments configured={configured} />;
}
