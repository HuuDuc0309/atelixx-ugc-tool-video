// /admin → the templates list is the admin home.
import { redirect } from 'next/navigation';

export default function AdminPage() {
  redirect('/admin/templates');
}
