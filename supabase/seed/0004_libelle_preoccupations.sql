-- =====================================================================
-- Seed 0004 : « doléance » devient « préoccupation » dans les textes modifiables de la base (prompt 12, D151)
--
-- Prérequis : migrations 0001 à 0013 exécutées.
-- Idempotent : peut être réexécuté sans erreur ni effet supplémentaire.
-- Aucune structure ne change : tables, colonnes, fonctions et adresses gardent « doleance ».
--
-- Ce que le script corrige (textes de modèle, encore à venir) :
--   1. les libellés des thèmes (doleance_themes.libelle), si le nouveau libellé tient en 60 caractères
--      et n'existe pas déjà ;
--   2. le modèle du message WhatsApp, le modèle du rappel de la carte d'engagement et la phrase
--      des pages de signatures (manifestes).
-- Ce que le script ne touche jamais :
--   - le texte de consentement (texte présenté au CEO, copié dans chaque signature) ;
--   - le titre, le sous-titre et le nom du document, les versions du texte ;
--   - les signatures, les consentements, le journal, le contenu des préoccupations déposées.
-- La requête finale liste ce qui contient encore le mot (avec ou sans accent) : si elle renvoie
-- des lignes, les corriger depuis l'administration.
-- =====================================================================

do $$
begin
  -- 1. Thèmes : même casse, sans dépasser 60 caractères ni créer de doublon (index unique sur lower(btrim(libelle)))
  update public.doleance_themes t
  set libelle = n.nouveau
  from (
    select id,
           replace(replace(replace(libelle, 'Doléance', 'Préoccupation'), 'doléance', 'préoccupation'),
                   'DOLÉANCE', 'PRÉOCCUPATION') as nouveau
    from public.doleance_themes
    where libelle like '%oléance%' or libelle like '%OLÉANCE%'
  ) n
  where t.id = n.id
    and char_length(btrim(n.nouveau)) between 2 and 60
    and not exists (
      select 1 from public.doleance_themes a
      where a.id <> n.id and lower(btrim(a.libelle)) = lower(btrim(n.nouveau))
    );

  -- 2. Modèles de messages et phrase des pages de signatures (le changement de ces colonnes est permis à tout statut)
  update public.manifestes
  set modele_message_whatsapp = replace(replace(replace(modele_message_whatsapp,
        'Doléance', 'Préoccupation'), 'doléance', 'préoccupation'), 'DOLÉANCE', 'PRÉOCCUPATION'),
      modele_rappel_carte = replace(replace(replace(modele_rappel_carte,
        'Doléance', 'Préoccupation'), 'doléance', 'préoccupation'), 'DOLÉANCE', 'PRÉOCCUPATION'),
      phrase_signatures = replace(replace(replace(phrase_signatures,
        'Doléance', 'Préoccupation'), 'doléance', 'préoccupation'), 'DOLÉANCE', 'PRÉOCCUPATION')
  where modele_message_whatsapp like '%oléance%' or modele_message_whatsapp like '%OLÉANCE%'
     or modele_rappel_carte like '%oléance%' or modele_rappel_carte like '%OLÉANCE%'
     or phrase_signatures like '%oléance%' or phrase_signatures like '%OLÉANCE%';
end;
$$;

-- Vérification : textes visibles et modifiables qui contiennent encore le mot (0 ligne attendue,
-- sauf un texte que le script ne touche pas volontairement : à corriger depuis l'administration).
select 'Thème' as texte, t.libelle as valeur
from public.doleance_themes t
where t.libelle ~* 'dol[ée]ance'
union all
select 'Modèle du message WhatsApp', m.modele_message_whatsapp from public.manifestes m where m.modele_message_whatsapp ~* 'dol[ée]ance'
union all
select 'Modèle du rappel de la carte', m.modele_rappel_carte from public.manifestes m where m.modele_rappel_carte ~* 'dol[ée]ance'
union all
select 'Phrase des pages de signatures', m.phrase_signatures from public.manifestes m where m.phrase_signatures ~* 'dol[ée]ance'
union all
select 'Texte de consentement (non modifié par ce script)', m.texte_consentement from public.manifestes m where m.texte_consentement ~* 'dol[ée]ance'
union all
select 'Titre, sous-titre ou nom du document (non modifiés par ce script)', concat_ws(' / ', m.titre, m.sous_titre, m.nom_document)
from public.manifestes m
where concat_ws(' ', m.titre, m.sous_titre, m.nom_document) ~* 'dol[ée]ance';
