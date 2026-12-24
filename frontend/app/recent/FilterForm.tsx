'use client';
import { basePath } from '@/lib/siteMode';

import Form from 'next/form';
import { useEffect, useRef, type ReactNode } from 'react';

export default function FilterForm({ children }: { children: ReactNode }) {
  const timer = useRef<number | undefined>(undefined);
  const composing = useRef(false);

  function cancel() {
    window.clearTimeout(timer.current);
  }

  useEffect(() => cancel, []);

  function schedule(form: HTMLFormElement) {
    cancel();
    timer.current = window.setTimeout(() => form.requestSubmit(), 450);
  }

  return (
    <Form
      action={basePath + '/recent'}
      replace
      scroll={false}
      className="wiki-search-panel"
      onSubmit={cancel}
      onCompositionStart={() => {
        composing.current = true;
        cancel();
      }}
      onCompositionEnd={(event) => {
        composing.current = false;
        schedule(event.currentTarget);
      }}
      onChange={(event) => {
        const field = event.target;
        if (
          field instanceof HTMLSelectElement ||
          (field instanceof HTMLInputElement && field.type === 'checkbox')
        ) {
          event.currentTarget.requestSubmit();
        } else if (field instanceof HTMLInputElement && !composing.current) {
          if (field.type === 'date' && field.validity.badInput) {
            cancel();
            return;
          }
          schedule(event.currentTarget);
        }
      }}
    >
      {children}
    </Form>
  );
}
