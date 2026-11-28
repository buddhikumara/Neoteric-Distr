import { useEffect } from "react";
import { toast } from "sonner";

export function useFeedback(error: string, notice = "") {
  useEffect(() => {
    if (error) toast.error("Action could not be completed", { description: error, duration: 10000 });
  }, [error]);
  useEffect(() => {
    if (notice) toast.success("Success", { description: notice, duration: 5000 });
  }, [notice]);
}
