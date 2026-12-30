import React, { useState, useEffect } from 'react';
import { Button } from '../../../../components/ui/button';
import { Label } from '../../../../components/ui/label';
import { AlertCircle, Plus, X } from 'lucide-react';

interface DiscrepancyFormProps {
  diffQty: number | null;
  initialReason?: string | null;
  onReasonChange: (reason: string | null) => void;
  disabled?: boolean;
}

const MAX_REASON_LENGTH = 100;

export function DiscrepancyForm({
  diffQty,
  initialReason = '',
  onReasonChange,
  disabled = false,
}: DiscrepancyFormProps) {
  const [reason, setReason] = useState(initialReason || '');
  const [expanded, setExpanded] = useState(Boolean(initialReason));
  const charCount = reason.length;

  useEffect(() => {
    setReason(initialReason || '');
    // `initialReason` is the controlled reason state, so only open when a reason arrives;
    // clearing the textarea while typing must not collapse the form.
    if (initialReason) setExpanded(true);
  }, [initialReason]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    if (value.length <= MAX_REASON_LENGTH) {
      setReason(value);
      onReasonChange(value || null);
    }
  };

  const hasDiff = diffQty !== null && diffQty !== 0;

  if (!expanded) {
    return (
      <Button
        disabled={disabled}
        onClick={() => setExpanded(true)}
        type="button"
        variant="outline"
      >
        <Plus className="h-4 w-4" />
        Thêm lý do
      </Button>
    );
  }

  return (
    <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-4">
      <div className="flex items-start gap-2">
        <AlertCircle className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <Label className="text-sm font-semibold text-amber-900">Lý do chênh lệch</Label>
          {hasDiff && (
            <p className="text-xs text-amber-800 mt-1">
              Chênh lệch {diffQty} đơn vị so với Số lượng hàng dùng được trong hệ thống.
            </p>
          )}
        </div>
        <button
          aria-label="Bỏ lý do"
          className="text-amber-700 hover:text-amber-900 disabled:opacity-50"
          disabled={disabled}
          onClick={() => {
            setReason('');
            setExpanded(false);
            onReasonChange(null);
          }}
          type="button"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <textarea
        value={reason}
        onChange={handleChange}
        disabled={disabled}
        placeholder="Ví dụ: phát hiện 1 sản phẩm bị móp góc, thiếu 2 tem..."
        maxLength={MAX_REASON_LENGTH}
        className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[#0f4c3a] focus:outline-none focus:ring-1 focus:ring-[#0f4c3a] disabled:bg-gray-100 disabled:text-gray-500 resize-none"
        rows={3}
      />

      <div className="text-xs text-gray-500">
        {charCount} / {MAX_REASON_LENGTH}
      </div>
    </div>
  );
}
