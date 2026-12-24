import Link from './WikiLink';

export default function UserLink({
  id,
  name,
}: {
  id?: number | string | null;
  name?: string | null;
}) {
  const label = name || '알 수 없음';
  return id && /^[1-9]\d*$/.test(String(id)) ? (
    <Link prefetch={false} className="text-[#0645ad] hover:underline" href={'/users/' + id}>
      {label}
    </Link>
  ) : (
    <>{label}</>
  );
}
