-- =====================================================================
-- 0012_document_pdf.sql
-- Prompt 10 : document officiel en PDF (Déclaration d'Abu Dhabi), pages de signatures générées, document assemblé.
-- Idempotente : réexécutable sans erreur. À exécuter après 0011, en un seul copier-coller dans le SQL Editor de Supabase.
--
-- 1. Nom du document configurable (Réglages, onglet Document) : nom court, genre (pour l'accord : « la Déclaration »,
--    « le Manifeste »), titre complet et sous-titre (colonnes titre et sous_titre existantes), phrase de la première
--    page des signatures. Le document en cours prend les valeurs de la Déclaration d'Abu Dhabi, une seule fois.
-- 2. Versions au format PDF : format (word ou pdf) et description du dépôt (pdf, jsonb : dossier dans le bucket imports,
--    nombre de pages, page des signatures, textes extraits, numérotation, zone du tableau, couleurs). Une version reste
--    figée : le trigger protège aussi ces colonnes.
-- 3. Commentaires : numéro de page (mode PDF). Les commentaires rattachés à un paragraphe (mode Word) restent valides.
-- 4. Stockage : imports accepte les PDF (25 Mo au plus), les images des pages (WebP, ou JPEG) et l'analyse du dépôt (JSON) ;
--    exports accepte un document assemblé jusqu'à 50 Mo (pages illustrées du PDF officiel).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Nom du document
-- ---------------------------------------------------------------------
alter table public.manifestes add column if not exists nom_document text not null default 'Manifeste';
alter table public.manifestes add column if not exists nom_document_feminin boolean not null default false;
alter table public.manifestes add column if not exists phrase_signatures text not null
  default 'Signé à Abu Dhabi, le 10 décembre 2026, et à distance depuis le Sénégal.';

alter table public.manifestes drop constraint if exists manifestes_nom_document_longueur;
alter table public.manifestes add constraint manifestes_nom_document_longueur
  check (char_length(btrim(nom_document)) between 2 and 80);
alter table public.manifestes drop constraint if exists manifestes_phrase_signatures_longueur;
alter table public.manifestes add constraint manifestes_phrase_signatures_longueur
  check (char_length(phrase_signatures) <= 300);

-- Le document en cours devient la Déclaration d'Abu Dhabi (seulement tant qu'il porte encore le nom d'origine)
update public.manifestes
set nom_document = 'Déclaration d''Abu Dhabi',
    nom_document_feminin = true,
    titre = 'Déclaration d''Abu Dhabi des CEO',
    sous_titre = 'Des dirigeants du secteur privé sénégalais de l''eau et de l''assainissement s''engagent'
where nom_document = 'Manifeste' and nom_document_feminin = false;


-- ---------------------------------------------------------------------
-- 2. Versions au format PDF
-- ---------------------------------------------------------------------
alter table public.manifeste_versions add column if not exists format text not null default 'word';
alter table public.manifeste_versions add column if not exists pdf jsonb;

alter table public.manifeste_versions drop constraint if exists manifeste_versions_format_valide;
alter table public.manifeste_versions add constraint manifeste_versions_format_valide
  check ((format = 'word' and pdf is null) or (format = 'pdf' and pdf is not null and jsonb_typeof(pdf) = 'object'));

-- Une version n'est jamais modifiée (0007), format et dépôt PDF compris
create or replace function public.proteger_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Une version du texte n''est jamais supprimée.';
  end if;
  if new.manifeste_id is distinct from old.manifeste_id
     or new.numero is distinct from old.numero
     or new.type is distinct from old.type
     or new.titre is distinct from old.titre
     or new.sous_titre is distinct from old.sous_titre
     or new.blocs is distinct from old.blocs
     or new.format is distinct from old.format
     or new.pdf is distinct from old.pdf then
    raise exception 'Une version du texte n''est jamais modifiée : une correction crée une nouvelle version.';
  end if;
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. Commentaires rattachés à une page (mode PDF)
-- ---------------------------------------------------------------------
alter table public.commentaires add column if not exists page int;
alter table public.commentaires drop constraint if exists commentaires_page_valide;
alter table public.commentaires add constraint commentaires_page_valide
  check (page is null or page between 1 and 500);


-- ---------------------------------------------------------------------
-- 4. Stockage
-- ---------------------------------------------------------------------
update storage.buckets
set file_size_limit = 26214400,
    allowed_mime_types = array[
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/pdf',
      'image/webp',
      'image/jpeg',
      'application/json'
    ]
where id = 'imports';

update storage.buckets
set file_size_limit = 52428800, allowed_mime_types = array['application/pdf']
where id = 'exports';
