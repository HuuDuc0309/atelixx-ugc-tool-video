'use client';

// /credit — balance + adjustment form.
// Write: contracts/05 POST /api/admin/credit/adjust (returns `{ balance }`).
// Read: contract 05 GET /api/admin/credit (T-933) = the legacy shared 'default' wallet. If that read fails
// the admin can still adjust — the adjust response carries the new balance.
// This screen only handles the legacy shared wallet; people who sign in with Google each have their own
// (`POST /api/admin/credit/adjust` accepts their `accountId`, no screen for it yet).
// Positive amounts are a refund, negative a deduct.
import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Ticket } from 'lucide-react';
import { DEFAULT_CREDIT_ACCOUNT_ID } from '@ugc/core';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { AdminField, AdminTextInput } from '@/components/admin/admin-controls';

const MAX_NOTE = 500;

export function CreditAdmin() {
  const toast = useToast();
  const [balance, setBalance] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    // Balance read is best-effort: the form still works without it (adjust returns the balance).
    api.getCredit().then(
      (res) => {
        if (active) setBalance(res.balance);
      },
      (err) => {
        if (active) setLoadError(errorMessage(err));
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  async function submit() {
    if (busyRef.current) return;
    const value = Number(amount);
    if (!amount.trim() || !Number.isFinite(value) || value === 0) {
      setAmountError('Nhập số khác 0.');
      return;
    }
    if (note.length > MAX_NOTE) {
      setNoteError(`Ghi chú tối đa ${MAX_NOTE} ký tự.`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFormError(null);
    try {
      const res = await api.admin.adjustCredit({
        accountId: DEFAULT_CREDIT_ACCOUNT_ID,
        amount: value,
        note: note.trim(),
      });
      setBalance(res.balance);
      setLoadError(null);
      setAmount('');
      setNote('');
      toast.show('Đã điều chỉnh credit.', 'success');
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-page-title font-extrabold text-text">Credit</h1>
        <p className="text-small text-muted">Ví dùng chung (dữ liệu cũ và chạy thử).</p>
      </header>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Ticket className="size-7 text-primary" aria-hidden />
            <div>
              <p className="text-small text-muted">Số dư hiện tại</p>
              <p className="text-page-title font-extrabold text-text">
                {balance === null ? '—' : balance.toLocaleString('vi-VN')}
              </p>
            </div>
          </div>
          {loadError && (
            <div className="flex items-center gap-2">
              <p role="alert" className="text-small text-danger">Không đọc được số dư.</p>
              <Button
                variant="ghost"
                icon={<RefreshCw className="size-4" aria-hidden />}
                onClick={() => setAttempt((n) => n + 1)}
              >
                Thử lại
              </Button>
            </div>
          )}
        </div>
      </Card>

      <Card title="Điều chỉnh">
        <form
          className="grid gap-4 sm:grid-cols-2"
          aria-label="Điều chỉnh credit"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <AdminField
            label="Số credit"
            htmlFor="credit-amount"
            hint="Dương = cộng thêm, âm = trừ bớt"
            error={amountError ?? undefined}
          >
            <AdminTextInput
              id="credit-amount"
              type="number"
              inputMode="numeric"
              value={amount}
              placeholder="vd: 100 hoặc -50"
              onChange={(value) => {
                setAmount(value);
                setAmountError(null);
                setFormError(null);
              }}
            />
          </AdminField>
          <AdminField label="Ghi chú" htmlFor="credit-note" error={noteError ?? undefined}>
            <AdminTextInput
              id="credit-note"
              value={note}
              maxLength={MAX_NOTE}
              placeholder="vd: Nạp tháng 12"
              onChange={(value) => {
                setNote(value);
                setNoteError(null);
              }}
            />
          </AdminField>
          {formError && (
            <p role="alert" className="text-body text-danger sm:col-span-2">
              {formError}
            </p>
          )}
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" variant="primary" loading={busy}>
              Điều chỉnh
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
