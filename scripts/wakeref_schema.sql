-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

-- Comptes admin, lus par private.is_admin() (migration 0040). Schéma non exposé par l'API.
CREATE TABLE private.admins (
                                     user_id uuid NOT NULL,
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT admins_pkey PRIMARY KEY (user_id)
);
-- Heures d'envoi du formulaire de contact, gardées un jour (migration 0042). Aucun contenu.
CREATE TABLE private.contact_sends (
                                     sent_at timestamp with time zone NOT NULL DEFAULT now()
);
-- Clés du connecteur Claude, empreintes seulement (migration 0043).
CREATE TABLE private.connector_keys (
                                     id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                     name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 80),
                                     key_hash bytea NOT NULL UNIQUE CHECK (octet_length(key_hash) = 32),
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT connector_keys_pkey PRIMARY KEY (id)
);
-- Fiches créées par le connecteur Claude ; sert aussi de compteur au plafond (migrations 0044 et 0045).
CREATE TABLE private.connector_drafts (
                                     id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                     kind text NOT NULL CHECK (kind = ANY (ARRAY['competition'::text, 'camp'::text, 'park'::text, 'coach'::text])),
                                     listing_id bigint NOT NULL,
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT connector_drafts_pkey PRIMARY KEY (id)
);
CREATE TABLE public.categories (
                                   id integer NOT NULL DEFAULT nextval('categories_id_seq'::regclass),
                                   name text NOT NULL UNIQUE,
                                   slug text NOT NULL UNIQUE,
                                   color text,
                                   sort_order integer DEFAULT 0,
                                   CONSTRAINT categories_pkey PRIMARY KEY (id)
);
CREATE TABLE public.figures (
                                id integer NOT NULL DEFAULT nextval('figures_id_seq'::regclass),
                                slug text NOT NULL UNIQUE,
                                name text NOT NULL,
                                category_id integer,
                                sport USER-DEFINED NOT NULL DEFAULT 'wakeboard'::sport_type,
                                difficulty smallint NOT NULL DEFAULT 1 CHECK (difficulty >= 1 AND difficulty <= 5),
                                description text,
                                description_en text,
                                tips ARRAY,
                                tips_en ARRAY,
                                is_switch boolean NOT NULL DEFAULT false,
                                switch_of integer,
                                published boolean NOT NULL DEFAULT true,
                                created_at timestamp with time zone DEFAULT now(),
                                updated_at timestamp with time zone DEFAULT now(),
                                contexts ARRAY,
                                approach ARRAY,
                                rotation ARRAY,
                                inverted boolean NOT NULL DEFAULT false,
                                rewind boolean NOT NULL DEFAULT false,
                                spin smallint NOT NULL DEFAULT 0,
                                inverts smallint NOT NULL DEFAULT 0,
                                rewind_degs ARRAY NOT NULL DEFAULT '{}'::smallint[],
                                built_on_id integer,
                                rotation_type ARRAY NOT NULL DEFAULT '{}'::text[] CHECK (rotation_type <@ ARRAY['ole'::text, 'handle_pass'::text]),
                                sports ARRAY NOT NULL,
                                tips_seated ARRAY,
                                tips_seated_en ARRAY,
                                tips_wakeskate ARRAY,
                                tips_wakeskate_en ARRAY,
                                aliases ARRAY NOT NULL DEFAULT '{}'::text[],
                                CONSTRAINT figures_pkey PRIMARY KEY (id),
                                CONSTRAINT figures_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id),
                                CONSTRAINT figures_switch_of_fkey FOREIGN KEY (switch_of) REFERENCES public.figures(id),
                                CONSTRAINT figures_built_on_id_fkey FOREIGN KEY (built_on_id) REFERENCES public.figures(id)
);
CREATE TABLE public.prerequisites (
                                      figure_id integer NOT NULL,
                                      requires_id integer NOT NULL,
                                      CONSTRAINT prerequisites_pkey PRIMARY KEY (figure_id, requires_id),
                                      CONSTRAINT prerequisites_figure_id_fkey FOREIGN KEY (figure_id) REFERENCES public.figures(id),
                                      CONSTRAINT prerequisites_requires_id_fkey FOREIGN KEY (requires_id) REFERENCES public.figures(id)
);
CREATE TABLE public.videos (
                               id integer NOT NULL DEFAULT nextval('videos_id_seq'::regclass),
                               figure_id integer NOT NULL,
                               title text,
                               file_path text,
                               source_type USER-DEFINED NOT NULL DEFAULT 'upload'::video_source,
                               source_url text,
                               creator_name text,
                               creator_url text,
                               caption text,
                               takedown_requested boolean NOT NULL DEFAULT false,
                               takedown_email text,
                               takedown_at timestamp with time zone,
                               sort_order integer DEFAULT 0,
                               uploaded_at timestamp with time zone DEFAULT now(),
                               sport USER-DEFINED,
                               performer_gender text CHECK (performer_gender = ANY (ARRAY['man'::text, 'woman'::text, 'other'::text])),
                               CONSTRAINT videos_pkey PRIMARY KEY (id),
                               CONSTRAINT videos_figure_id_fkey FOREIGN KEY (figure_id) REFERENCES public.figures(id)
);
CREATE TABLE public.takedown_requests (
                                          id integer NOT NULL DEFAULT nextval('takedown_requests_id_seq'::regclass),
                                          video_id integer,
                                          name text,
                                          email text NOT NULL,
                                          message text,
                                          handled boolean NOT NULL DEFAULT false,
                                          created_at timestamp with time zone DEFAULT now(),
                                          CONSTRAINT takedown_requests_pkey PRIMARY KEY (id),
                                          CONSTRAINT takedown_requests_bornes CHECK (char_length(email) >= 3 AND char_length(email) <= 254 AND coalesce(char_length(name), 0) <= 120 AND coalesce(char_length(message), 0) <= 5000),
                                          CONSTRAINT takedown_requests_video_id_fkey FOREIGN KEY (video_id) REFERENCES public.videos(id)
);
CREATE TABLE public.video_submissions (
                                          id integer NOT NULL DEFAULT nextval('video_submissions_id_seq'::regclass),
                                          figure_id integer NOT NULL,
                                          source_url text NOT NULL,
                                          title text,
                                          creator_name text,
                                          creator_url text,
                                          caption text,
                                          status text NOT NULL DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])),
                                          submitted_at timestamp with time zone DEFAULT now(),
                                          CONSTRAINT video_submissions_pkey PRIMARY KEY (id),
                                          CONSTRAINT video_submissions_bornes CHECK (char_length(source_url) <= 500 AND source_url ~* '^https?://' AND (creator_url IS NULL OR (char_length(creator_url) <= 500 AND creator_url ~* '^https?://')) AND coalesce(char_length(title), 0) <= 160 AND coalesce(char_length(creator_name), 0) <= 120 AND coalesce(char_length(caption), 0) <= 2000),
                                          CONSTRAINT video_submissions_figure_id_fkey FOREIGN KEY (figure_id) REFERENCES public.figures(id)
);
CREATE TABLE public.compositions (
                                     id text NOT NULL,
                                     name text CHECK (name IS NULL OR char_length(name) <= 80),
                                     data jsonb NOT NULL CHECK (pg_column_size(data) <= 51200),
                                     score integer,
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT compositions_pkey PRIMARY KEY (id)
);
CREATE TABLE public.parcours (
                                     id text NOT NULL,
                                     name text NOT NULL UNIQUE CHECK (char_length(name) >= 1 AND char_length(name) <= 80),
                                     data jsonb NOT NULL CHECK (pg_column_size(data) <= 51200),
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     updated_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT parcours_pkey PRIMARY KEY (id)
);
CREATE TABLE public.figure_views (
                                     figure_id integer NOT NULL,
                                     day date NOT NULL DEFAULT CURRENT_DATE,
                                     views integer NOT NULL DEFAULT 0,
                                     CONSTRAINT figure_views_pkey PRIMARY KEY (figure_id, day),
                                     CONSTRAINT figure_views_figure_id_fkey FOREIGN KEY (figure_id) REFERENCES public.figures(id)
);
CREATE TABLE public.judge_runs (
                                   id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                   name text NOT NULL CHECK (char_length(name) <= 120),
                                   discipline USER-DEFINED NOT NULL,
                                   grid_key text NOT NULL,
                                   difficulty text NOT NULL CHECK (difficulty = ANY (ARRAY['easy'::text, 'medium'::text, 'hard'::text])),
                                   category text,
                                   source_type USER-DEFINED NOT NULL DEFAULT 'upload'::video_source,
                                   video_path text,
                                   video_url text,
                                   solution jsonb NOT NULL CHECK (pg_column_size(solution) <= 51200),
                                   published boolean NOT NULL DEFAULT false,
                                   created_at timestamp with time zone NOT NULL DEFAULT now(),
                                   updated_at timestamp with time zone NOT NULL DEFAULT now(),
                                   CONSTRAINT judge_runs_pkey PRIMARY KEY (id)
);
CREATE TABLE public.parks (
                                     id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                     name text NOT NULL CHECK (char_length(btrim(name)) >= 1 AND char_length(btrim(name)) <= 160),
                                     url text CHECK (char_length(url) <= 500 AND url ~* '^https?://'::text),
                                     logo_path text CHECK (char_length(logo_path) <= 500),
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     updated_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT parks_pkey PRIMARY KEY (id)
);
CREATE TABLE public.competitions (
                                     id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                     name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 160),
                                     date_start date NOT NULL,
                                     date_end date,
                                     date_precision text NOT NULL DEFAULT 'day'::text CHECK (date_precision = ANY (ARRAY['day'::text, 'year'::text])),
                                     park_id bigint REFERENCES public.parks(id) ON DELETE RESTRICT,
                                     affiliation text NOT NULL DEFAULT 'independent'::text CHECK (affiliation = ANY (ARRAY['federal'::text, 'independent'::text])),
                                     tour_name text CHECK (char_length(tour_name) <= 160),
                                     tour_url text CHECK (char_length(tour_url) <= 500),
                                     cancelled boolean NOT NULL DEFAULT false,
                                     info_url text CHECK (char_length(info_url) <= 500),
                                     entry_url text CHECK (char_length(entry_url) <= 500),
                                     live_video_url text CHECK (char_length(live_video_url) <= 500),
                                     live_scoring_url text CHECK (char_length(live_scoring_url) <= 500),
                                     organiser_instagram_url text CHECK (char_length(organiser_instagram_url) <= 500),
                                     poster_path text CHECK (char_length(poster_path) <= 500),
                                     logo_path text CHECK (char_length(logo_path) <= 500),
                                     published boolean NOT NULL DEFAULT true,
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     updated_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT competitions_pkey PRIMARY KEY (id),
                                     CONSTRAINT competitions_dates_ordered CHECK (date_end IS NULL OR date_end >= date_start),
                                     CONSTRAINT competitions_year_is_dec31 CHECK (date_precision <> 'year' OR (EXTRACT(month FROM date_start) = 12 AND EXTRACT(day FROM date_start) = 31 AND date_end IS NULL)),
                                     CONSTRAINT competitions_urls_http CHECK (coalesce(tour_url, 'https://') ~* '^https?://' AND coalesce(info_url, 'https://') ~* '^https?://' AND coalesce(entry_url, 'https://') ~* '^https?://' AND coalesce(live_video_url, 'https://') ~* '^https?://' AND coalesce(live_scoring_url, 'https://') ~* '^https?://' AND coalesce(organiser_instagram_url, 'https://') ~* '^https?://')
);
CREATE TABLE public.competition_videos (
                                     id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                     competition_id bigint NOT NULL,
                                     url text NOT NULL CHECK (char_length(url) >= 1 AND char_length(url) <= 500 AND url ~* '^https?://'),
                                     title text CHECK (char_length(title) <= 160),
                                     sort_order integer NOT NULL DEFAULT 0,
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT competition_videos_pkey PRIMARY KEY (id),
                                     CONSTRAINT competition_videos_competition_id_fkey FOREIGN KEY (competition_id) REFERENCES public.competitions(id) ON DELETE CASCADE
);
CREATE TABLE public.competition_submissions (
                                     id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                     name text NOT NULL CHECK (char_length(name) >= 2 AND char_length(name) <= 160),
                                     date_text text NOT NULL CHECK (char_length(date_text) >= 2 AND char_length(date_text) <= 80),
                                     url text CHECK (url IS NULL OR (char_length(url) <= 500 AND url ~* '^https?://')),
                                     status text NOT NULL DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'handled'::text, 'rejected'::text])),
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT competition_submissions_pkey PRIMARY KEY (id)
);
CREATE TABLE public.camps (
                                     id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                     name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 160),
                                     date_start date NOT NULL,
                                     date_end date,
                                     date_precision text NOT NULL DEFAULT 'day'::text CHECK (date_precision = ANY (ARRAY['day'::text, 'year'::text])),
                                     park_id bigint REFERENCES public.parks(id) ON DELETE RESTRICT,
                                     cancelled boolean NOT NULL DEFAULT false,
                                     info_url text CHECK (char_length(info_url) <= 500),
                                     entry_url text CHECK (char_length(entry_url) <= 500),
                                     organiser_instagram_url text CHECK (char_length(organiser_instagram_url) <= 500),
                                     poster_path text CHECK (char_length(poster_path) <= 500),
                                     logo_path text CHECK (char_length(logo_path) <= 500),
                                     published boolean NOT NULL DEFAULT true,
                                     international boolean NOT NULL DEFAULT false,
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     updated_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT camps_pkey PRIMARY KEY (id),
                                     CONSTRAINT camps_dates_ordered CHECK (date_end IS NULL OR date_end >= date_start),
                                     CONSTRAINT camps_year_is_dec31 CHECK (date_precision <> 'year'::text OR (EXTRACT(month FROM date_start) = 12 AND EXTRACT(day FROM date_start) = 31 AND date_end IS NULL)),
                                     CONSTRAINT camps_urls_http CHECK (coalesce(info_url, 'https://'::text) ~* '^https?://'::text AND coalesce(entry_url, 'https://'::text) ~* '^https?://'::text AND coalesce(organiser_instagram_url, 'https://'::text) ~* '^https?://'::text)
);
CREATE TABLE public.coaches (
                                     id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                     name text NOT NULL CHECK (char_length(btrim(name)) >= 1 AND char_length(btrim(name)) <= 160),
                                     instagram_url text CHECK (char_length(instagram_url) <= 500 AND instagram_url ~* '^https?://'::text),
                                     photo_path text CHECK (char_length(photo_path) <= 500),
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     updated_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT coaches_pkey PRIMARY KEY (id)
);
CREATE TABLE public.camp_coaches (
                                     camp_id bigint NOT NULL,
                                     coach_id bigint NOT NULL,
                                     sort_order smallint NOT NULL DEFAULT 0,
                                     CONSTRAINT camp_coaches_pkey PRIMARY KEY (camp_id, coach_id),
                                     CONSTRAINT camp_coaches_camp_id_fkey FOREIGN KEY (camp_id) REFERENCES public.camps(id) ON DELETE CASCADE,
                                     CONSTRAINT camp_coaches_coach_id_fkey FOREIGN KEY (coach_id) REFERENCES public.coaches(id) ON DELETE RESTRICT
);
CREATE TABLE public.coach_views (
                                     coach_id bigint NOT NULL,
                                     day date NOT NULL DEFAULT CURRENT_DATE,
                                     views integer NOT NULL DEFAULT 0,
                                     CONSTRAINT coach_views_pkey PRIMARY KEY (coach_id, day),
                                     CONSTRAINT coach_views_coach_id_fkey FOREIGN KEY (coach_id) REFERENCES public.coaches(id) ON DELETE CASCADE
);
CREATE TABLE public.camp_submissions (
                                     id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                                     name text NOT NULL CHECK (char_length(name) >= 2 AND char_length(name) <= 160),
                                     date_text text NOT NULL CHECK (char_length(date_text) >= 2 AND char_length(date_text) <= 80),
                                     url text CHECK (url IS NULL OR (char_length(url) <= 500 AND url ~* '^https?://')),
                                     status text NOT NULL DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'handled'::text, 'rejected'::text])),
                                     created_at timestamp with time zone NOT NULL DEFAULT now(),
                                     CONSTRAINT camp_submissions_pkey PRIMARY KEY (id)
);
CREATE TABLE public.camp_views (
                                     camp_id bigint NOT NULL,
                                     day date NOT NULL DEFAULT CURRENT_DATE,
                                     views integer NOT NULL DEFAULT 0,
                                     CONSTRAINT camp_views_pkey PRIMARY KEY (camp_id, day),
                                     CONSTRAINT camp_views_camp_id_fkey FOREIGN KEY (camp_id) REFERENCES public.camps(id) ON DELETE CASCADE
);
CREATE TABLE public.page_routes (
                                     path text NOT NULL,
                                     label text NOT NULL,
                                     CONSTRAINT page_routes_pkey PRIMARY KEY (path)
);
CREATE TABLE public.page_views (
                                     path text NOT NULL,
                                     day date NOT NULL DEFAULT CURRENT_DATE,
                                     views integer NOT NULL DEFAULT 0,
                                     CONSTRAINT page_views_pkey PRIMARY KEY (path, day),
                                     CONSTRAINT page_views_path_fkey FOREIGN KEY (path) REFERENCES public.page_routes(path) ON DELETE CASCADE
);
CREATE TABLE public.competition_views (
                                     competition_id bigint NOT NULL,
                                     day date NOT NULL DEFAULT CURRENT_DATE,
                                     views integer NOT NULL DEFAULT 0,
                                     CONSTRAINT competition_views_pkey PRIMARY KEY (competition_id, day),
                                     CONSTRAINT competition_views_competition_id_fkey FOREIGN KEY (competition_id) REFERENCES public.competitions(id) ON DELETE CASCADE
);
