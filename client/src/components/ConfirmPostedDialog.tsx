import { AlertTriangle, X } from "lucide-react";

interface Props {
  open: boolean;
  action?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmPostedDialog({ open, action = "change", onConfirm, onCancel }: Props) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm mx-4">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2 text-amber-600 font-semibold">
            <AlertTriangle className="h-5 w-5" />
            Posted Document
          </div>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-600"><X size={16} /></button>
        </div>
        <div className="px-5 py-4">
          <p className="text-sm text-gray-700">
            You cannot {action} this document after you have posted it.
          </p>
          <p className="text-sm text-gray-500 mt-1">Continue?</p>
        </div>
        <div className="flex justify-end gap-2 px-5 pb-5">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
