// /credit — add credit to a customer (T-954) + the legacy shared wallet (T-044).
import { CreditAdmin } from './credit-admin';
import { UserCreditAdd } from './user-credit-add';

export default function AdminCreditPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-page-title font-extrabold text-text">Credit</h1>
      <UserCreditAdd />
      <CreditAdmin />
    </div>
  );
}
