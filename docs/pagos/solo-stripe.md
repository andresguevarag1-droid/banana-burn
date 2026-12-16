# Solo Stripe (16 dic 2026)

Decisión de Andrés: todos los pagos, en todos los países, van por Stripe.

**Por qué:** el 15 dic una cuenta vieja tocó el plan anual 3 veces en el muro de planes. Esa pantalla todavía abría el pago en ONVO, que respondió 400.

## Qué va por Stripe
| Qué | Dónde |
|---|---|
| Pagar un plan: cuenta nueva, vieja, renovación rechazada o cambio de plan | `/bienvenida` y `/pago/checkout?plan=&pago=` → `/api/pagos/stripe` |
| Guardar la tarjeta sin cobrar hoy (condominios, cambiar la de un cobro programado) | `/api/pagos/stripe/tarjeta` |
| Prueba de un socio (H2U) | `/api/pagos/stripe/prueba` |
| Retos y temporadas (un solo pago) | `/pago/reto`, `/pago/temporada` → `/api/pagos/stripe/compra` |

## Qué queda de ONVO y Tilopay, y por qué
Nada nuevo puede empezar ahí (lo vigila `stripe-solo.test.ts`). Solo queda el código que cierra lo que ya existía: cobrar tarjetas
guardadas, renovar, cancelar, devolver y recibir el webhook de ONVO. Si se borra con alguien adentro, ONVO le seguiría cobrando y
la app ya no podría cancelarle, o una tarjeta guardada no se cobraría.

**Para borrarlo del todo**, esta consulta (Supabase → SQL Editor, solo lee) tiene que dar 0 en las tres filas:

```sql
select 'suscripciones vivas' as que, count(*) from public.subscriptions
  where provider in ('onvo', 'tilopay') and (status in ('active', 'trialing', 'past_due') or (status = 'incomplete' and created_at > now() - interval '2 days'))
union all
select 'cobros programados o en curso', count(*) from public.trial_charges t
  join public.payment_methods p on p.user_id = t.user_id
  where p.provider in ('onvo', 'tilopay') and t.status in ('scheduled', 'retry_scheduled', 'charging', 'pending', 'unknown')
union all
select 'devoluciones pendientes', count(*) from public.refund_requests
  where provider in ('onvo', 'tilopay') and status = 'pendiente';
```

Con 0 en las tres se borran: `onvo.ts` (pasando antes `profilePlanFor`, `expectedAmountMinor` y `estimatePeriodEnd` a otro archivo),
`onvo-intro.ts`, `tilopay.ts`, `tilopay-billing.ts`, `/api/pagos/webhook`, sus ramas en `trial-billing.ts`, y las variables `ONVO_*` y
`TILOPAY_*` de Vercel.

## Antes de publicar
- En Vercel (producción): `STRIPE_ENABLED=1` y las tres llaves. Sin eso nadie puede pagar: ya no hay procesador de respaldo.
- El webhook de Stripe ya escucha `payment_intent.succeeded`, que también confirma retos y temporadas. No hay migración nueva.
