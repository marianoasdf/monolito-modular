"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  CatalogProductView,
  CatalogView,
} from "../../../../modules/rotisserie/application/services/GetCatalogService";
import { MAX_UNITS_PER_PRODUCT } from "../../../../modules/rotisserie/domain/value-objects/orderTypes";
import type { WeeklyMenuDayKey } from "../../../../modules/rotisserie/infra/settings/rotisserieWeeklyMenu";
import { CategoryNav } from "./CategoryNav";
import { CheckoutSheet, type CartLine, type CheckoutForm } from "./CheckoutSheet";
import { formatArs } from "./formatArs";
import { QuantityControl } from "./QuantityControl";
import { SITE_CONTAINER } from "./siteUi";
import { WhatsAppIcon } from "./BrandMark";

export interface DailyMenuView {
  todayKey: WeeklyMenuDayKey;
  todayLabel: string;
  todayDescription: string;
  week: { key: WeeklyMenuDayKey; label: string; description: string }[];
  /** Producto de la carta que se agrega al pedido. Null si está oculto o sin stock. */
  product: CatalogProductView | null;
  blurb: string;
}

interface RotisserieOrderFlowProps {
  tenantSlug: string;
  /** `` en el dominio propio, `/{slug}/rotisserie` por slug. */
  orderBasePath: string;
  /** Categorías a listar. El menú del día, si existe, va aparte en `dailyMenu`. */
  categories: CatalogView;
  deliveryFeeInCents: number;
  dailyMenu?: DailyMenuView;
  /** Chat de WhatsApp con un mensaje para preguntar por el menú de hoy. */
  askTodayUrl: string;
}

const EMPTY_FORM: CheckoutForm = {
  customerName: "",
  customerPhone: "",
  fulfillmentType: "pickup",
  deliveryAddress: "",
  paymentMethod: "cash",
  notes: "",
};

function sectionId(categoryId: string): string {
  return `carta-${categoryId}`;
}

function canAddMore(product: CatalogProductView, quantity: number): boolean {
  if (quantity >= MAX_UNITS_PER_PRODUCT) {
    return false;
  }
  return product.stockQuantity === undefined || quantity < product.stockQuantity;
}

export function RotisserieOrderFlow({
  tenantSlug,
  orderBasePath,
  categories,
  deliveryFeeInCents,
  dailyMenu,
  askTodayUrl,
}: RotisserieOrderFlowProps): React.JSX.Element {
  const router = useRouter();

  const productIndex = useMemo(() => {
    const index = new Map<string, CatalogProductView>();
    for (const category of categories) {
      for (const product of category.products) {
        index.set(product.id, product);
      }
    }
    if (dailyMenu?.product) {
      index.set(dailyMenu.product.id, dailyMenu.product);
    }
    return index;
  }, [categories, dailyMenu]);

  const [cart, setCart] = useState<Record<string, number>>({});
  const [sheetOpen, setSheetOpen] = useState(false);
  const [form, setForm] = useState<CheckoutForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const lines = useMemo<CartLine[]>(() => {
    const result: CartLine[] = [];
    for (const [productId, quantity] of Object.entries(cart)) {
      const product = productIndex.get(productId);
      if (!product || quantity <= 0) {
        continue;
      }
      result.push({
        productId,
        name: product.name,
        priceInCents: product.priceInCents,
        quantity,
        canIncrease: canAddMore(product, quantity),
      });
    }
    return result;
  }, [cart, productIndex]);

  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const subtotalInCents = lines.reduce((sum, line) => sum + line.priceInCents * line.quantity, 0);
  const appliedDeliveryFee = form.fulfillmentType === "delivery" ? deliveryFeeInCents : 0;
  const totalInCents = subtotalInCents + appliedDeliveryFee;

  const changeQuantity = useCallback(
    (productId: string, delta: number): void => {
      setCart((current) => {
        const product = productIndex.get(productId);
        if (!product) {
          return current;
        }
        const stockCap = product.stockQuantity ?? MAX_UNITS_PER_PRODUCT;
        const cap = Math.min(stockCap, MAX_UNITS_PER_PRODUCT);
        const quantity = Math.min((current[productId] ?? 0) + delta, cap);
        const next = { ...current };
        if (quantity <= 0) {
          delete next[productId];
        } else {
          next[productId] = quantity;
        }
        return next;
      });
    },
    [productIndex],
  );

  const closeSheet = useCallback(() => setSheetOpen(false), []);

  function updateForm(patch: Partial<CheckoutForm>): void {
    setForm((current) => ({ ...current, ...patch }));
  }

  async function submitOrder(): Promise<void> {
    setErrors([]);

    if (lines.length === 0) {
      setErrors(["Agregá al menos un producto al pedido."]);
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/rotisserie/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug,
          customerName: form.customerName,
          customerPhone: form.customerPhone,
          fulfillmentType: form.fulfillmentType,
          deliveryAddress: form.fulfillmentType === "delivery" ? form.deliveryAddress : undefined,
          paymentMethod: form.paymentMethod,
          notes: form.notes || undefined,
          items: lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
        }),
      });

      const data = (await response.json()) as { orderId?: string; message?: string; errors?: string[] };

      if (!response.ok || !data.orderId) {
        setErrors(data.errors ?? [data.message ?? "No pudimos crear el pedido."]);
        setSubmitting(false);
        return;
      }

      router.push(`${orderBasePath}/order/${data.orderId}`);
    } catch {
      setErrors(["Hubo un problema de conexión. Probá de nuevo."]);
      setSubmitting(false);
    }
  }

  const navItems = useMemo(() => categories.map((category) => ({ id: category.id, name: category.name })), [categories]);

  return (
    <>
      {dailyMenu ? (
        <div className={`${SITE_CONTAINER} mb-8`}>
          <DailyMenuCard
            dailyMenu={dailyMenu}
            quantity={dailyMenu.product ? (cart[dailyMenu.product.id] ?? 0) : 0}
            onChange={(delta) => dailyMenu.product && changeQuantity(dailyMenu.product.id, delta)}
            askTodayUrl={askTodayUrl}
          />
        </div>
      ) : null}

      {/* Sin wrapper propio: el sticky necesita que su contenedor abarque toda la carta. */}
      <CategoryNav items={navItems} sectionId={sectionId} />

      <main className={`${SITE_CONTAINER} pb-6`}>
        {categories.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-zinc-300 bg-white p-6 text-center">
            <p className="font-medium">La carta todavía no está cargada.</p>
            <a
              href={askTodayUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-emerald-700 underline-offset-4 hover:underline"
            >
              <WhatsAppIcon className="h-4 w-4" />
              Pedí por WhatsApp
            </a>
          </div>
        ) : (
          categories.map((category) => (
            <section
              key={category.id}
              id={sectionId(category.id)}
              className="scroll-mt-20 pt-8"
              aria-labelledby={`${sectionId(category.id)}-title`}
            >
              <h2
                id={`${sectionId(category.id)}-title`}
                className="px-1 font-site-display text-lg font-semibold tracking-wide text-zinc-900"
              >
                {category.name}
              </h2>
              {category.products.length === 0 ? (
                <p className="mt-2 px-1 text-sm text-zinc-500">Sin productos por ahora.</p>
              ) : (
                <ul className="mt-3 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white px-4 shadow-sm">
                  {category.products.map((product) => {
                    const quantity = cart[product.id] ?? 0;
                    return (
                      <li key={product.id} className="flex items-center gap-4 py-3.5">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium leading-snug text-zinc-900">{product.name}</p>
                          {product.description ? (
                            <p className="mt-0.5 text-sm leading-snug text-zinc-500">{product.description}</p>
                          ) : null}
                          <p className="mt-1 text-sm font-semibold tabular-nums text-zinc-900">
                            {formatArs(product.priceInCents)}
                          </p>
                        </div>
                        <QuantityControl
                          productName={product.name}
                          quantity={quantity}
                          canIncrease={canAddMore(product, quantity)}
                          onChange={(delta) => changeQuantity(product.id, delta)}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))
        )}
      </main>

      {itemCount > 0 && !sheetOpen ? (
        <div className="rs-cart-bar pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="pointer-events-auto mx-auto flex h-14 w-full max-w-3xl items-center justify-between rounded-2xl bg-zinc-900 px-5 text-white shadow-xl shadow-zinc-900/25 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <span className="flex items-center gap-3">
              <span className="grid h-7 min-w-[1.75rem] place-items-center rounded-full bg-white px-2 text-sm font-bold tabular-nums text-zinc-900">
                {itemCount}
              </span>
              <span className="font-semibold">Ver mi pedido</span>
            </span>
            <span className="font-semibold tabular-nums">{formatArs(subtotalInCents)}</span>
          </button>
        </div>
      ) : null}

      <CheckoutSheet
        open={sheetOpen}
        onClose={closeSheet}
        lines={lines}
        onChangeQuantity={changeQuantity}
        subtotalInCents={subtotalInCents}
        deliveryFeeInCents={deliveryFeeInCents}
        totalInCents={totalInCents}
        form={form}
        onFormChange={updateForm}
        onSubmit={() => void submitOrder()}
        submitting={submitting}
        errors={errors}
      />
    </>
  );
}

interface DailyMenuCardProps {
  dailyMenu: DailyMenuView;
  quantity: number;
  onChange: (delta: number) => void;
  askTodayUrl: string;
}

function DailyMenuCard({ dailyMenu, quantity, onChange, askTodayUrl }: DailyMenuCardProps): React.JSX.Element {
  const { product, todayDescription, todayLabel, todayKey, week, blurb } = dailyMenu;
  const hasToday = todayDescription.trim().length > 0;

  return (
    <article className="relative -mt-7 rounded-2xl border border-zinc-200 bg-white p-5 shadow-lg shadow-zinc-900/5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Menú del día · {todayLabel}</p>
          <h2 className="mt-1.5 text-lg font-semibold leading-snug text-zinc-900">
            {hasToday ? todayDescription : "Consultá el menú de hoy"}
          </h2>
          <p className="mt-1 text-sm text-zinc-500">{blurb}</p>
          {!hasToday ? (
            <a
              href={askTodayUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 underline-offset-4 hover:underline"
            >
              <WhatsAppIcon className="h-4 w-4" />
              Preguntar qué hay hoy
            </a>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          {product ? (
            <>
              <span className="text-lg font-semibold tabular-nums text-zinc-900">{formatArs(product.priceInCents)}</span>
              <QuantityControl
                productName={product.name}
                quantity={quantity}
                canIncrease={canAddMore(product, quantity)}
                onChange={onChange}
              />
            </>
          ) : (
            <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600">Agotado</span>
          )}
        </div>
      </div>

      <details className="group mt-4 border-t border-zinc-100 pt-3">
        <summary className="flex items-center justify-between text-sm font-medium text-zinc-700">
          Ver el menú de toda la semana
          <svg
            className="h-4 w-4 text-zinc-400 transition-transform group-open:rotate-180"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
        <ul className="mt-3 grid gap-1.5">
          {week.map((day) => {
            const isToday = day.key === todayKey;
            return (
              <li
                key={day.key}
                className={`flex gap-3 rounded-lg px-3 py-2 text-sm ${
                  isToday ? "bg-zinc-900 text-white" : "bg-zinc-50 text-zinc-700"
                }`}
              >
                <span className="w-20 shrink-0 font-semibold">{day.label}</span>
                <span className={isToday ? "text-zinc-100" : "text-zinc-600"}>{day.description || "Consultar"}</span>
              </li>
            );
          })}
        </ul>
      </details>
    </article>
  );
}
