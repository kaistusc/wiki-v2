'use client';

function choose(form: HTMLFormElement | null, days: number) {
  if (!form) return;
  const dates = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
  const now = Date.now();
  const start = form.elements.namedItem('from') as HTMLInputElement;
  const end = form.elements.namedItem('to') as HTMLInputElement;
  start.value = dates.format(now - (days - 1) * 86400000);
  end.value = dates.format(now);
  form.requestSubmit();
}
export default function Periods() {
  return (
    <>
      {[1, 7, 30].map((d) => (
        <button
          key={d}
          className="cursor-pointer text-[#0645ad] hover:underline"
          type="button"
          onClick={(e) => choose(e.currentTarget.form, d)}
        >
          {d === 1 ? '오늘' : d + '일'}
        </button>
      ))}
    </>
  );
}
