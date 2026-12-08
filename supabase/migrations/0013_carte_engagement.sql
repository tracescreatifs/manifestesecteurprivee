-- =====================================================================
-- 0013_carte_engagement.sql
-- Prompt 11 : carte d'engagement en ligne (annexe 2 de la Déclaration d'Abu Dhabi).
-- Idempotente : réexécutable sans erreur. À exécuter après 0012, en un seul copier-coller dans le SQL Editor de Supabase.
-- Purement additive : une table, une colonne de réglage, des fonctions. Le code déjà en ligne fonctionne avant et après.
--
-- Règles (D144 à D150) :
-- - une carte par invitation signée (une par entreprise signataire), ou par signataire sur place ;
-- - jamais exigée pour signer ; le CEO la remplit et la modifie tant que les signatures ne sont pas closes
--   (statut « gele » et date limite non dépassée, contrôlés ici), puis elle est verrouillée ;
-- - lue par les admins seulement, jamais publiée individuellement ni montrée aux autres CEO ;
-- - un admin peut la saisir (signataire sur place, carte remise sur papier) jusqu'à la publication ;
-- - libellés exacts présentés au moment de l'enregistrement historisés avec la carte (comme les consentements) ;
-- - journal : création, modification, saisie par un admin, export (jamais le contenu).
--
-- 1. Table public.cartes_engagement, contraintes en base
-- 2. Triggers : modifie_le, aucune écriture après la publication
-- 3. Sécurité : RLS (admins actifs), aucun accès anon ni CEO direct
-- 4. Fonctions : enregistrement par le CEO (clé secrète), saisie par un admin (session), export journalisé
-- 5. Réglage : modèle du message WhatsApp « Rappeler la carte d'engagement »
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Cartes d'engagement
-- ---------------------------------------------------------------------
create table if not exists public.cartes_engagement (
  id uuid primary key default gen_random_uuid(),
  manifeste_id uuid not null references public.manifestes (id) on delete cascade,
  -- Rattachement : l'invitation (signature en ligne), ou la signature sur place ; jamais les deux
  invitation_id uuid references public.invitations (id) on delete cascade,
  signature_id uuid references public.signatures (id) on delete cascade,
  -- Entreprise telle qu'imprimée dans la signature au moment de l'enregistrement (non modifiable sur la carte)
  entreprise_nom text not null,
  secteur text,
  representant text not null,
  representant_fonction text not null,

  -- 1. Investissement ou mobilisation de financements
  financement boolean not null default false,
  financement_montant bigint,
  -- 2. Participation au capital de SEN'EAU ou d'une société de projet PPP
  capital boolean not null default false,
  capital_precision text,
  -- 3. Mutualisation : groupement, consortium ou société de projet commune
  mutualisation boolean not null default false,
  mutualisation_precision text,
  -- 4. Emplois locaux
  emplois boolean not null default false,
  emplois_total integer,
  emplois_femmes integer,
  emplois_jeunes integer,
  -- 5. Politique d'intégrité et de conformité
  integrite boolean not null default false,
  integrite_etat text,
  -- 6. Gestion responsable de l'eau
  gestion_eau boolean not null default false,
  eau_pertes boolean not null default false,
  eau_reutilisation boolean not null default false,
  eau_solaire boolean not null default false,
  -- 7. Solution, référence ou expertise à partager
  partage boolean not null default false,
  partage_precision text,
  -- 8. Programme de renforcement des capacités avec le Ministère
  capacites boolean not null default false,
  -- 9. Contribution RSE au guichet social du Fonds O'lèle
  rse boolean not null default false,
  rse_montant bigint,
  -- 10. Groupes de travail
  groupes boolean not null default false,
  groupe_fonds_bleu boolean not null default false,
  groupe_contenu_local boolean not null default false,
  groupe_paiements boolean not null default false,

  -- Ce que l'entreprise attend en retour
  attentes text,

  -- Modèle de la carte : version et libellés exacts présentés lors de l'enregistrement
  modele_version text not null,
  modele_libelles jsonb not null,
  -- Auteur du dernier enregistrement : le CEO (son lien) ou un admin (saisie)
  auteur_type text not null default 'ceo',
  saisie_par uuid references public.admins (user_id) on delete set null,
  -- Clé anti-doublon du dernier enregistrement (une carte renvoyée après une coupure n'est jamais réécrite)
  cle_idempotence text not null,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),

  constraint cartes_rattachement check (num_nonnulls(invitation_id, signature_id) = 1),
  constraint cartes_entreprise_longueur check (char_length(btrim(entreprise_nom)) between 1 and 200),
  constraint cartes_secteur_longueur check (secteur is null or char_length(secteur) between 1 and 120),
  constraint cartes_representant_longueur check (char_length(btrim(representant)) between 1 and 160),
  constraint cartes_fonction_longueur check (char_length(btrim(representant_fonction)) between 1 and 120),
  -- Montants en FCFA : entiers positifs, indicatifs, seulement si l'engagement est coché
  constraint cartes_financement check (
    financement_montant is null or (financement and financement_montant between 1 and 1000000000000000)),
  constraint cartes_rse check (rse_montant is null or (rse and rse_montant between 1 and 1000000000000000)),
  -- Précisions : seulement si l'engagement est coché
  constraint cartes_capital check (
    capital_precision is null or (capital and char_length(capital_precision) between 1 and 200)),
  constraint cartes_mutualisation check (
    mutualisation_precision is null or (mutualisation and char_length(mutualisation_precision) between 1 and 200)),
  constraint cartes_partage check (
    partage_precision is null or (partage and char_length(partage_precision) between 1 and 400)),
  -- Emplois : entiers positifs ou nuls ; dont femmes et dont jeunes au plus égaux au total quand il est saisi
  constraint cartes_emplois check (
    (emplois or (emplois_total is null and emplois_femmes is null and emplois_jeunes is null))
    and (emplois_total is null or emplois_total between 0 and 10000000)
    and (emplois_femmes is null or emplois_femmes between 0 and 10000000)
    and (emplois_jeunes is null or emplois_jeunes between 0 and 10000000)
    and (emplois_total is null or emplois_femmes is null or emplois_femmes <= emplois_total)
    and (emplois_total is null or emplois_jeunes is null or emplois_jeunes <= emplois_total)),
  -- Intégrité : « en place » ou « en cours d'adoption », obligatoire si l'engagement est coché
  constraint cartes_integrite check (
    (integrite and integrite_etat is not null and integrite_etat in ('en_place', 'en_cours'))
    or (not integrite and integrite_etat is null)),
  -- Gestion de l'eau et groupes de travail : au moins un choix si l'engagement est coché, aucun sinon
  constraint cartes_eau check (
    (gestion_eau and (eau_pertes or eau_reutilisation or eau_solaire))
    or (not gestion_eau and not eau_pertes and not eau_reutilisation and not eau_solaire)),
  constraint cartes_groupes check (
    (groupes and (groupe_fonds_bleu or groupe_contenu_local or groupe_paiements))
    or (not groupes and not groupe_fonds_bleu and not groupe_contenu_local and not groupe_paiements)),
  constraint cartes_attentes_longueur check (attentes is null or char_length(attentes) between 1 and 600),
  constraint cartes_modele check (
    char_length(modele_version) between 1 and 40 and jsonb_typeof(modele_libelles) = 'object'),
  constraint cartes_auteur check (auteur_type in ('ceo', 'admin') and (auteur_type = 'admin' or saisie_par is null)),
  constraint cartes_cle_longueur check (char_length(cle_idempotence) between 16 and 64),
  constraint cartes_cle_unique unique (cle_idempotence)
);
-- Une carte par invitation, une par signature sur place
create unique index if not exists cartes_invitation_unique on public.cartes_engagement (invitation_id)
  where invitation_id is not null;
create unique index if not exists cartes_signature_unique on public.cartes_engagement (signature_id)
  where signature_id is not null;
create index if not exists cartes_manifeste_idx on public.cartes_engagement (manifeste_id);


-- ---------------------------------------------------------------------
-- 2. Triggers
-- ---------------------------------------------------------------------
drop trigger if exists maj_modifie_le on public.cartes_engagement;
create trigger maj_modifie_le before update on public.cartes_engagement
  for each row execute function public.maj_modifie_le();

-- Après la publication, plus aucune carte n'est créée ni modifiée ; le rattachement ne change jamais
create or replace function public.proteger_carte_engagement()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_statut public.statut_manifeste;
begin
  select m.statut into v_statut from public.manifestes m where m.id = new.manifeste_id;
  if v_statut = 'publie' then
    raise exception 'document_publie';
  end if;
  if tg_op = 'UPDATE' and (
    new.manifeste_id is distinct from old.manifeste_id
    or new.invitation_id is distinct from old.invitation_id
    or new.signature_id is distinct from old.signature_id
    or new.cree_le is distinct from old.cree_le
  ) then
    raise exception 'carte_rattachement_fige';
  end if;
  return new;
end;
$$;
drop trigger if exists cartes_engagement_protegees on public.cartes_engagement;
create trigger cartes_engagement_protegees before insert or update on public.cartes_engagement
  for each row execute function public.proteger_carte_engagement();


-- ---------------------------------------------------------------------
-- 3. Sécurité : lecture et écriture par les admins actifs seulement (RLS) ; aucun accès anon ni CEO direct :
--    les CEO passent par les routes serveur, qui valident le jeton et écrivent avec la clé secrète.
--    Aucune suppression (sauf le script 9000, exécuté dans le SQL Editor).
-- ---------------------------------------------------------------------
alter table public.cartes_engagement enable row level security;

drop policy if exists cartes_lecture on public.cartes_engagement;
create policy cartes_lecture on public.cartes_engagement for select to authenticated using (public.est_admin());
drop policy if exists cartes_ajout on public.cartes_engagement;
create policy cartes_ajout on public.cartes_engagement for insert to authenticated with check (public.est_admin());
drop policy if exists cartes_modification on public.cartes_engagement;
create policy cartes_modification on public.cartes_engagement for update to authenticated
  using (public.est_admin()) with check (public.est_admin());

revoke all on public.cartes_engagement from anon, authenticated;
grant select, insert, update on public.cartes_engagement to authenticated;
grant all on public.cartes_engagement to service_role;


-- ---------------------------------------------------------------------
-- 4. Fonctions
--    Codes d'erreur : cle_invalide, lien_invalide, non_autorise, non_signataire, pas_ouvert, cartes_closes,
--    document_publie, acces_refuse, introuvable, carte_invalide.
-- ---------------------------------------------------------------------

-- Lecture d'une carte saisie (JSON du serveur) : valeurs nettoyées, détails effacés quand l'engagement n'est pas coché.
-- Fonction pure, sans accès aux tables.
create or replace function public.carte_engagement_depuis_json(p_carte jsonb)
returns public.cartes_engagement
language plpgsql
immutable
set search_path = ''
as $$
declare
  r public.cartes_engagement;
begin
  if p_carte is null or jsonb_typeof(p_carte) <> 'object' then
    raise exception 'carte_invalide';
  end if;
  r := jsonb_populate_record(null::public.cartes_engagement, p_carte);
  r.secteur := nullif(btrim(coalesce(r.secteur, '')), '');
  r.representant := btrim(coalesce(r.representant, ''));
  r.representant_fonction := btrim(coalesce(r.representant_fonction, ''));
  r.financement := coalesce(r.financement, false);
  r.capital := coalesce(r.capital, false);
  r.mutualisation := coalesce(r.mutualisation, false);
  r.emplois := coalesce(r.emplois, false);
  r.integrite := coalesce(r.integrite, false);
  r.gestion_eau := coalesce(r.gestion_eau, false);
  r.partage := coalesce(r.partage, false);
  r.capacites := coalesce(r.capacites, false);
  r.rse := coalesce(r.rse, false);
  r.groupes := coalesce(r.groupes, false);
  r.financement_montant := case when r.financement then r.financement_montant end;
  r.capital_precision := case when r.capital then nullif(btrim(coalesce(r.capital_precision, '')), '') end;
  r.mutualisation_precision := case when r.mutualisation then nullif(btrim(coalesce(r.mutualisation_precision, '')), '') end;
  r.emplois_total := case when r.emplois then r.emplois_total end;
  r.emplois_femmes := case when r.emplois then r.emplois_femmes end;
  r.emplois_jeunes := case when r.emplois then r.emplois_jeunes end;
  r.integrite_etat := case when r.integrite then r.integrite_etat end;
  r.eau_pertes := r.gestion_eau and coalesce(r.eau_pertes, false);
  r.eau_reutilisation := r.gestion_eau and coalesce(r.eau_reutilisation, false);
  r.eau_solaire := r.gestion_eau and coalesce(r.eau_solaire, false);
  r.partage_precision := case when r.partage then nullif(btrim(coalesce(r.partage_precision, '')), '') end;
  r.rse_montant := case when r.rse then r.rse_montant end;
  r.groupe_fonds_bleu := r.groupes and coalesce(r.groupe_fonds_bleu, false);
  r.groupe_contenu_local := r.groupes and coalesce(r.groupe_contenu_local, false);
  r.groupe_paiements := r.groupes and coalesce(r.groupe_paiements, false);
  r.attentes := nullif(btrim(coalesce(r.attentes, '')), '');
  return r;
exception
  when invalid_text_representation or numeric_value_out_of_range or datatype_mismatch or invalid_parameter_value then
    raise exception 'carte_invalide';
end;
$$;

-- Écriture commune (création ou modification), appelée par les deux fonctions ci-dessous seulement.
-- Renvoie l'identifiant et si la carte vient d'être créée.
create or replace function public.ecrire_carte_engagement(
  p_manifeste_id uuid,
  p_invitation_id uuid,
  p_signature_id uuid,
  p_entreprise text,
  p_carte jsonb,
  p_modele jsonb,
  p_cle text,
  p_admin_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.cartes_engagement;
  v_id uuid;
  v_version text := btrim(coalesce(p_modele ->> 'version', ''));
  v_libelles jsonb := p_modele -> 'libelles';
  v_auteur text := case when p_admin_id is null then 'ceo' else 'admin' end;
begin
  -- Une session d'admin n'écrit qu'à son propre nom ; l'écriture au nom du CEO est réservée au serveur (clé secrète)
  if p_admin_id is null then
    if current_user = 'authenticated' then
      raise exception 'acces_refuse';
    end if;
  elsif p_admin_id is distinct from auth.uid() or not public.est_admin() then
    raise exception 'acces_refuse';
  end if;

  r := public.carte_engagement_depuis_json(p_carte);
  if v_version = '' or v_libelles is null or jsonb_typeof(v_libelles) <> 'object' then
    raise exception 'carte_invalide';
  end if;

  -- Une écriture à la fois par rattachement
  perform pg_advisory_xact_lock(hashtext('carte-rattachement:' || coalesce(p_invitation_id, p_signature_id)::text));
  select c.id into v_id from public.cartes_engagement c
  where (p_invitation_id is not null and c.invitation_id = p_invitation_id)
     or (p_signature_id is not null and c.signature_id = p_signature_id)
  for update;

  begin
    if v_id is null then
      insert into public.cartes_engagement (
        manifeste_id, invitation_id, signature_id, entreprise_nom, secteur, representant, representant_fonction,
        financement, financement_montant, capital, capital_precision, mutualisation, mutualisation_precision,
        emplois, emplois_total, emplois_femmes, emplois_jeunes, integrite, integrite_etat,
        gestion_eau, eau_pertes, eau_reutilisation, eau_solaire, partage, partage_precision, capacites,
        rse, rse_montant, groupes, groupe_fonds_bleu, groupe_contenu_local, groupe_paiements, attentes,
        modele_version, modele_libelles, auteur_type, saisie_par, cle_idempotence
      )
      values (
        p_manifeste_id, p_invitation_id, p_signature_id, p_entreprise, r.secteur, r.representant, r.representant_fonction,
        r.financement, r.financement_montant, r.capital, r.capital_precision, r.mutualisation, r.mutualisation_precision,
        r.emplois, r.emplois_total, r.emplois_femmes, r.emplois_jeunes, r.integrite, r.integrite_etat,
        r.gestion_eau, r.eau_pertes, r.eau_reutilisation, r.eau_solaire, r.partage, r.partage_precision, r.capacites,
        r.rse, r.rse_montant, r.groupes, r.groupe_fonds_bleu, r.groupe_contenu_local, r.groupe_paiements, r.attentes,
        v_version, v_libelles, v_auteur, p_admin_id, p_cle
      )
      returning id into v_id;
      return jsonb_build_object('id', v_id, 'creee', true);
    end if;

    update public.cartes_engagement set
      entreprise_nom = p_entreprise,
      secteur = r.secteur,
      representant = r.representant,
      representant_fonction = r.representant_fonction,
      financement = r.financement,
      financement_montant = r.financement_montant,
      capital = r.capital,
      capital_precision = r.capital_precision,
      mutualisation = r.mutualisation,
      mutualisation_precision = r.mutualisation_precision,
      emplois = r.emplois,
      emplois_total = r.emplois_total,
      emplois_femmes = r.emplois_femmes,
      emplois_jeunes = r.emplois_jeunes,
      integrite = r.integrite,
      integrite_etat = r.integrite_etat,
      gestion_eau = r.gestion_eau,
      eau_pertes = r.eau_pertes,
      eau_reutilisation = r.eau_reutilisation,
      eau_solaire = r.eau_solaire,
      partage = r.partage,
      partage_precision = r.partage_precision,
      capacites = r.capacites,
      rse = r.rse,
      rse_montant = r.rse_montant,
      groupes = r.groupes,
      groupe_fonds_bleu = r.groupe_fonds_bleu,
      groupe_contenu_local = r.groupe_contenu_local,
      groupe_paiements = r.groupe_paiements,
      attentes = r.attentes,
      modele_version = v_version,
      modele_libelles = v_libelles,
      auteur_type = v_auteur,
      saisie_par = p_admin_id,
      cle_idempotence = p_cle
    where id = v_id;
    return jsonb_build_object('id', v_id, 'creee', false);
  exception
    when check_violation or not_null_violation then
      raise exception 'carte_invalide';
  end;
end;
$$;

-- Le CEO enregistre sa carte depuis son lien (clé secrète, après validation du jeton par le serveur) :
-- invitation non rejetée, signature active, signatures ouvertes (statut « gele » et date limite non dépassée).
create or replace function public.enregistrer_carte_engagement(
  p_invitation_id uuid,
  p_carte jsonb,
  p_modele jsonb,
  p_cle text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_inv public.invitations%rowtype;
  v_man public.manifestes%rowtype;
  v_sig public.signatures%rowtype;
  v_existante public.cartes_engagement%rowtype;
  v_resultat jsonb;
begin
  if p_cle is null or p_cle !~ '^[A-Za-z0-9-]{16,64}$' then
    raise exception 'cle_invalide';
  end if;

  -- Renvoi (coupure réseau, double clic) : même clé, rien n'est réécrit
  perform pg_advisory_xact_lock(hashtext('carte:' || p_cle));
  select * into v_existante from public.cartes_engagement c where c.cle_idempotence = p_cle;
  if found then
    if v_existante.invitation_id is distinct from p_invitation_id then
      raise exception 'cle_invalide';
    end if;
    return jsonb_build_object('id', v_existante.id, 'creee', false, 'renvoi', true);
  end if;

  select * into v_inv from public.invitations i where i.id = p_invitation_id;
  if not found then
    raise exception 'lien_invalide';
  end if;
  if v_inv.verification = 'rejete' then
    raise exception 'non_autorise';
  end if;
  select * into v_man from public.manifestes m where m.id = v_inv.manifeste_id;
  if v_man.statut = 'redaction' then
    raise exception 'pas_ouvert';
  end if;
  if v_man.statut <> 'gele' or now() > v_man.date_limite then
    raise exception 'cartes_closes';
  end if;
  select * into v_sig from public.signatures s
  where s.invitation_id = v_inv.id and s.retiree_le is null
  order by s.signe_le desc
  limit 1;
  if not found then
    raise exception 'non_signataire';
  end if;

  v_resultat := public.ecrire_carte_engagement(
    v_inv.manifeste_id, v_inv.id, null, v_sig.entreprise_nom, p_carte, p_modele, p_cle, null
  );

  -- Jamais le contenu de la carte dans le journal
  insert into public.journal (acteur_type, acteur_id, action, cible_type, cible_id, details)
  values (
    'ceo', v_inv.id,
    case when (v_resultat ->> 'creee')::boolean then 'carte_engagement_creee' else 'carte_engagement_modifiee' end,
    'carte_engagement', (v_resultat ->> 'id')::uuid,
    jsonb_build_object('nom', btrim(coalesce(v_sig.prenom, '') || ' ' || coalesce(v_sig.nom, '')), 'entreprise', v_sig.entreprise_nom)
  );

  return v_resultat || jsonb_build_object('renvoi', false);
end;
$$;

-- Un admin actif saisit la carte d'un signataire (sur place, ou carte remise sur papier), jusqu'à la publication.
-- Rattachement : p_invitation_id (signature en ligne active) ou p_signature_id (signataire sur place actif).
create or replace function public.saisir_carte_engagement(
  p_invitation_id uuid,
  p_signature_id uuid,
  p_carte jsonb,
  p_modele jsonb,
  p_cle text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sig public.signatures%rowtype;
  v_statut public.statut_manifeste;
  v_existante public.cartes_engagement%rowtype;
  v_resultat jsonb;
begin
  if not public.est_admin() then
    raise exception 'acces_refuse';
  end if;
  if num_nonnulls(p_invitation_id, p_signature_id) <> 1 then
    raise exception 'introuvable';
  end if;
  if p_cle is null or p_cle !~ '^[A-Za-z0-9-]{16,64}$' then
    raise exception 'cle_invalide';
  end if;

  perform pg_advisory_xact_lock(hashtext('carte:' || p_cle));
  select * into v_existante from public.cartes_engagement c where c.cle_idempotence = p_cle;
  if found then
    if v_existante.invitation_id is distinct from p_invitation_id or v_existante.signature_id is distinct from p_signature_id then
      raise exception 'cle_invalide';
    end if;
    return jsonb_build_object('id', v_existante.id, 'creee', false, 'renvoi', true);
  end if;

  if p_invitation_id is not null then
    select * into v_sig from public.signatures s
    where s.invitation_id = p_invitation_id and s.retiree_le is null
    order by s.signe_le desc
    limit 1;
    if not found then
      raise exception 'non_signataire';
    end if;
  else
    select * into v_sig from public.signatures s
    where s.id = p_signature_id and s.origine = 'sur_place' and s.retiree_le is null;
    if not found then
      raise exception 'introuvable';
    end if;
  end if;

  select m.statut into v_statut from public.manifestes m where m.id = v_sig.manifeste_id;
  if v_statut = 'publie' then
    raise exception 'document_publie';
  end if;
  if v_statut = 'redaction' then
    raise exception 'pas_ouvert';
  end if;

  v_resultat := public.ecrire_carte_engagement(
    v_sig.manifeste_id, p_invitation_id, p_signature_id, v_sig.entreprise_nom, p_carte, p_modele, p_cle, auth.uid()
  );

  insert into public.journal (acteur_type, acteur_id, action, cible_type, cible_id, details)
  values (
    'admin', auth.uid(), 'carte_engagement_saisie', 'carte_engagement', (v_resultat ->> 'id')::uuid,
    jsonb_build_object(
      'nom', btrim(coalesce(v_sig.prenom, '') || ' ' || coalesce(v_sig.nom, '')),
      'entreprise', v_sig.entreprise_nom,
      'creee', (v_resultat ->> 'creee')::boolean
    )
  );

  return v_resultat || jsonb_build_object('renvoi', false);
end;
$$;

-- Droits : le CEO passe par le serveur (clé secrète) ; la saisie et l'écriture commune exigent une session d'admin actif
revoke execute on function public.carte_engagement_depuis_json(jsonb) from public, anon;
revoke execute on function public.ecrire_carte_engagement(uuid, uuid, uuid, text, jsonb, jsonb, text, uuid) from public, anon;
revoke execute on function public.enregistrer_carte_engagement(uuid, jsonb, jsonb, text) from public, anon, authenticated;
revoke execute on function public.saisir_carte_engagement(uuid, uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.carte_engagement_depuis_json(jsonb) to authenticated, service_role;
grant execute on function public.ecrire_carte_engagement(uuid, uuid, uuid, text, jsonb, jsonb, text, uuid) to authenticated, service_role;
grant execute on function public.enregistrer_carte_engagement(uuid, jsonb, jsonb, text) to service_role;
grant execute on function public.saisir_carte_engagement(uuid, uuid, jsonb, jsonb, text) to authenticated;


-- ---------------------------------------------------------------------
-- 5. Modèle du message « Rappeler la carte d'engagement » (Réglages, Messages), au nom de la Task Force
--    Variables : {prenom} et {lien}. Même mise en forme WhatsApp que l'invitation.
-- ---------------------------------------------------------------------
alter table public.manifestes add column if not exists modele_rappel_carte text not null default
  E'Bonjour {prenom},\n\nMerci d''avoir signé la *Déclaration d''Abu Dhabi*.\n\nPour la compléter, il vous reste à remplir votre carte d''engagement : elle précise les formes de soutien de votre entreprise au programme collectif. C''est rapide, avec votre lien personnel :\n{lien}\n\nJe reste à votre disposition sur ce numéro pour toute question.\n\n_Khadija Sall_\n_Coordinatrice de la Task Force du secteur privé sénégalais de l''eau et de l''assainissement_';

alter table public.manifestes drop constraint if exists manifestes_modele_rappel_carte_longueur;
alter table public.manifestes add constraint manifestes_modele_rappel_carte_longueur
  check (char_length(modele_rappel_carte) between 1 and 2000);
