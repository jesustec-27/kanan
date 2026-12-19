-- Avisos de consulta pública y quién puede cambiarlos.
--
-- Las columnas conservan los nombres en camelCase del modelo de Gen 2
-- ("tipoProyecto", "fechaLimite"...), entre comillas: así la app y la
-- ingesta leen y escriben los mismos campos que antes.

create table public.aviso (
  -- El expediente identifica el aviso: volver a correr la ingesta del día
  -- actualiza el aviso en vez de duplicarlo. Los de Semarnat usan su clave
  -- (31YU2026U0082).
  expediente text primary key,
  -- Sin valor = Diario Oficial (avisos de antes de que existiera el campo).
  fuente text check (fuente in ('diario_oficial', 'gaceta_semarnat')),
  modalidad text,
  -- Solo federales: lo que hay alrededor del punto aproximado (Entorno, en
  -- compartido/terreno.ts).
  entorno jsonb,
  -- Alertas de desmonte de Global Forest Watch (compartido/desmonte.ts).
  alertas jsonb,

  "tipoProyecto" text,
  "nombreProyecto" text,
  descripcion text,
  promovente text,

  municipio text not null,
  localidad text,
  tablajes text[],
  "superficieM2" double precision,

  -- Vértices tal como vienen en el aviso: [{ x, y }] en UTM 16N.
  -- lat/lng es el centro, ya convertido, para el mapa.
  "coordenadasUtm" jsonb,
  lat double precision,
  lng double precision,
  -- Cobertura del terreno según el satélite (compartido/terreno.ts).
  terreno jsonb,
  -- Dónde están los árboles medidos, para la vista 3D. Aparte porque pesa
  -- decenas de KB: la lista no lo pide.
  "terrenoCeldas" jsonb,
  cenotes jsonb,
  -- Explicación sencilla y preguntas para la MIA (compartido/impacto.ts).
  impacto jsonb,

  "fechaPublicacion" date not null,
  -- 5 días hábiles sin fines de semana ni días inhábiles oficiales.
  "fechaLimite" date not null,
  -- Sin calendario de inhábiles del año: puede recorrerse hacia adelante.
  "fechaLimiteAproximada" boolean,
  "diasPlazo" integer,

  -- Siempre, para que cada ficha ligue al documento original.
  "pdfUrl" text not null,
  pagina integer not null,
  "textoOriginal" text,

  -- Cualquiera lee también los pendientes (decisión del 17 dic): la ficha
  -- avisa cuando aún no lo revisa una persona.
  estado text check (estado in ('pendiente_revision', 'publicado')),
  confianza text check (confianza in ('alta', 'media', 'baja')),

  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

-- Quién es administrador: una tabla, no un dato del token.
create table public.administrador (user_id text primary key);

alter table public.aviso enable row level security;
alter table public.administrador enable row level security;

-- Todo lo guardado ya es público en el Diario Oficial: cualquiera lo lee,
-- con o sin sesión.
create policy "aviso_lectura_publica" on public.aviso for select
  to anon, authenticated using (true);

create policy "aviso_admin_alta" on public.aviso for insert
  to authenticated with check (
    exists (select 1 from public.administrador a where a.user_id = (select auth.uid()))
  );
create policy "aviso_admin_cambio" on public.aviso for update
  to authenticated
  using (exists (select 1 from public.administrador a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.administrador a where a.user_id = (select auth.uid())));
create policy "aviso_admin_baja" on public.aviso for delete
  to authenticated using (
    exists (select 1 from public.administrador a where a.user_id = (select auth.uid()))
  );

create policy "administrador_se_ve" on public.administrador for select
  to authenticated using (user_id = (select auth.uid()));

grant select on public.aviso to anon, authenticated;
grant insert, update, delete on public.aviso to authenticated;
grant select on public.administrador to authenticated;
