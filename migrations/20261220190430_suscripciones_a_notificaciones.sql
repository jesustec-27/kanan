-- Quién quiere una notificación del navegador cuando llega un proyecto a un
-- municipio. Sin cuenta y sin datos personales: solo la dirección que da el
-- servicio de notificaciones del navegador y sus dos llaves de cifrado.
--
-- El público solo puede agregar filas; nadie las lee ni las cambia desde la
-- app. Para dejar de recibir, el navegador anula su suscripción y la ingesta
-- borra las filas de esa dirección cuando el servicio responde 404 o 410.

create table public.suscripcion_push (
  -- Solo los servicios de notificaciones de los navegadores: la ingesta hace
  -- POST a esta dirección, así que no puede ser cualquier URL.
  endpoint text not null check (
    length(endpoint) < 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'
  ),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}=*$'),
  municipio text not null check (length(municipio) between 2 and 60),
  "createdAt" timestamptz not null default now(),
  primary key (endpoint, municipio)
);

alter table public.suscripcion_push enable row level security;

create policy "suscripcion_push_alta" on public.suscripcion_push for insert
  to anon, authenticated with check (true);

grant insert on public.suscripcion_push to anon, authenticated;
