'use client';

// /credit — add whole-number credit to one signed-in customer's wallet (T-954).
// GET /api/admin/credit/users + POST /api/admin/credit/add. No user is pre-selected, so credit can
// only go to someone the admin picked.
import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { CreditUserDto } from '@ugc/core';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { AdminField, AdminSelect, AdminTextInput } from '@/components/admin/admin-controls';

const MAX_NOTE = 500;

export function UserCreditAdd() {
  const toast = useToast();
  const [users, setUsers] = useState<CreditUserDto[] | null>(null);
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    api.admin.listCreditUsers().then(
      (res) => {
        if (active) setUsers(res.users);
      },
      (err) => {
        if (active) setLoadError(errorMessage(err));
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  const selected = users?.find((user) => user.id === userId) ?? null;
  const empty = users !== null && users.length === 0;

  async function submit() {
    if (busyRef.current) return;
    const value = Number(amount);
    setFormError(null);
    if (!selected) {
      setUserError('Chọn người dùng.');
      return;
    }
    if (!Number.isInteger(value) || value <= 0) {
      setAmountError('Nhập số nguyên lớn hơn 0.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await api.admin.addCredit({ userId: selected.id, amount: value, note: note.trim() });
      setUsers(
        (current) =>
          current?.map((user) => (user.id === res.userId ? { ...user, balance: res.balance } : user)) ?? null,
      );
      setAmount('');
      setNote('');
      toast.show(`Đã cộng ${value.toLocaleString('vi-VN')} credit cho ${selected.email}.`, 'success');
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Card title="Cộng credit cho người dùng">
      {loadError && (
        <div className="mb-4 flex items-center gap-2">
          <p role="alert" className="text-small text-danger">Không tải được danh sách người dùng.</p>
          <Button
            variant="ghost"
            icon={<RefreshCw className="size-4" aria-hidden />}
            onClick={() => setAttempt((n) => n + 1)}
          >
            Thử lại
          </Button>
        </div>
      )}
      <form
        className="grid gap-4 sm:grid-cols-2"
        aria-label="Cộng credit cho người dùng"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <AdminField
          label="Người dùng"
          htmlFor="add-credit-user"
          hint={selected ? `Số dư: ${selected.balance.toLocaleString('vi-VN')}` : undefined}
          error={userError ?? undefined}
        >
          <AdminSelect
            id="add-credit-user"
            value={userId}
            placeholder={empty ? 'Chưa có người dùng' : 'Chọn người dùng'}
            options={(users ?? []).map((user) => ({ value: user.id, label: `${user.name} — ${user.email}` }))}
            disabled={busy || users === null || empty}
            onChange={(value) => {
              setUserId(value);
              setUserError(null);
              setFormError(null);
            }}
          />
        </AdminField>
        <AdminField label="Số credit" htmlFor="add-credit-amount" error={amountError ?? undefined}>
          <AdminTextInput
            id="add-credit-amount"
            type="number"
            inputMode="numeric"
            value={amount}
            placeholder="vd: 100"
            disabled={busy}
            onChange={(value) => {
              setAmount(value);
              setAmountError(null);
              setFormError(null);
            }}
          />
        </AdminField>
        <AdminField label="Ghi chú" htmlFor="add-credit-note" className="sm:col-span-2">
          <AdminTextInput
            id="add-credit-note"
            value={note}
            maxLength={MAX_NOTE}
            placeholder="vd: Nạp tháng 12"
            disabled={busy}
            onChange={setNote}
          />
        </AdminField>
        {formError && (
          <p role="alert" className="text-body text-danger sm:col-span-2">
            {formError}
          </p>
        )}
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" variant="primary" loading={busy}>
            Cộng credit
          </Button>
        </div>
      </form>
    </Card>
  );
}
