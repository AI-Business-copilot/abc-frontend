import { useEffect, useRef } from 'react';

import { supabase, supabaseConfigured } from '@/lib/supabase';

/** Một bảng cần theo dõi. `filter` là điều kiện PostgREST, ví dụ `audit_id=eq.<id>`. */
export interface RealtimeSubscription {
  table: string;
  filter?: string;
}

/**
 * Khoảng lặng gom nhiều event thành một lần gọi.
 *
 * Gán hàng loạt ghi hàng trăm dòng kiểm kê trong một lần, mà mỗi dòng là một event riêng.
 * Gọi lại API sau mỗi event sẽ dồn hàng trăm request; gom lại rồi gọi một lần thì không.
 */
const DEBOUNCE_MS = 400;

/**
 * Gọi `onChange` khi bảng trong `subscriptions` có thay đổi.
 *
 * Payload của event không được dùng: API backend trả sẵn dữ liệu đã format
 * (tên sản phẩm, người được giao, số liệu đếm), nên event chỉ là tín hiệu "có thay đổi,
 * hãy tải lại".
 */
export function useRealtimeInvalidate(
  subscriptions: RealtimeSubscription[],
  onChange: () => void,
  deps: unknown[] = [],
) {
  // Giữ callback mới nhất mà không cần mở lại channel mỗi lần component render.
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  // Chuỗi filter là điều kiện của việc subscribe, nên nó phải nằm trong deps.
  const key = subscriptions.map((s) => `${s.table}:${s.filter ?? ''}`).join('|');

  useEffect(() => {
    if (!supabaseConfigured || subscriptions.length === 0) return;

    let timer: number | undefined;

    const channel = supabase.channel(`realtime:${crypto.randomUUID()}`);

    for (const subscription of subscriptions) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: subscription.table,
          ...(subscription.filter ? { filter: subscription.filter } : {}),
        },
        () => {
          if (timer !== undefined) window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            timer = undefined;
            changeRef.current();
          }, DEBOUNCE_MS);
        },
      );
    }

    channel.subscribe();

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps]);
}
