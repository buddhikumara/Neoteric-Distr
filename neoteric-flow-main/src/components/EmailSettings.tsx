import { useEffect, useState } from "react";
export function EmailSettings() {
  const [status, setStatus] = useState("Checking email configuration…");
  useEffect(() => {
    fetch("/api/notifications")
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        setStatus(
          data.configured
            ? `Sender: ${data.from}. SMTP settings are present; delivery is verified when an email is sent.`
            : "Email delivery is not configured. Add the info@neoterix.lk mailbox SMTP settings in cPanel.",
        );
      })
      .catch(() => setStatus("Unable to check email configuration."));
  }, []);
  return (
    <div className="rounded-xl border p-4 text-sm">
      <h3 className="font-bold">Email delivery</h3>
      <p>{status}</p>
      <p className="mt-2 text-muted-foreground">
        Password resets use the email on each user account. Invoice notifications use the customer
        email saved with the invoice.
      </p>
    </div>
  );
}
