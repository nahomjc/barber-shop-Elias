import QRCode from "qrcode";
import { PrintButton } from "@/components/print-button";
import { Card } from "@/components/ui";
import { requireAdmin } from "@/server/guard";

export default async function QrPage() {
  await requireAdmin();
  const username = process.env.BOT_USERNAME?.replace(/^@/, "");
  const link = username ? `https://t.me/${username}?start=shop` : "";
  const dataUrl = link
    ? await QRCode.toDataURL(link, { width: 720, margin: 2, errorCorrectionLevel: "M" })
    : "";

  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold">Shop QR code</h1>
      <p className="mb-4 text-sm text-muted-foreground">Print this and put it on the wall. Scanning opens the booking bot.</p>
      {link ? (
        <Card className="mx-auto max-w-md p-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={dataUrl} alt="Telegram booking QR code" className="mx-auto w-full max-w-sm" />
          <p className="mt-3 text-sm">{link}</p>
          <div className="no-print mt-4 flex justify-center gap-2">
            <a className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground" href={dataUrl} download="elias-beauty-salon-qr.png">
              Download
            </a>
          <PrintButton />
          </div>
        </Card>
      ) : (
        <Card className="p-4 text-sm">Set BOT_USERNAME to generate the QR code.</Card>
      )}
    </div>
  );
}
