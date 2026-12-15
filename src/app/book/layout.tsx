import { Phone } from "@/components/book/phone";

export const dynamic = "force-dynamic";

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return <Phone>{children}</Phone>;
}
