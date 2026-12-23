-- WakeRef — fiches des figures : formulations inclusives (FR)
-- Généré le 2026-12-23. À relire, puis appliquer dans l'éditeur SQL Supabase.
--
--   * descriptions : « le rider » -> « tu », comme dans les conseils
--   * conseils : plus d'adjectif masculin adressé à la personne qui lit
--     (« reste groupé » -> « garde le corps groupé »)
--   * vocabulaire : « coupe côté talons / orteils » -> « coupe sur les talons /
--     les pointes de pieds », « monte le kicker » -> « monte sur le kicker »
--
-- Seuls les fragments listés sont remplacés ; l'anglais n'est pas touché.
-- Chaque fragment doit être présent EXACTEMENT une fois dans sa fiche : sinon
-- (fiche modifiée entre-temps, script déjà passé) tout est annulé.

begin;

do $maj$
declare
  r record;
  texte text;
  n int;
begin
  for r in select * from (values
    ('press', 'description', 'où le rider met', 'où tu mets'),
    ('osmosis', 'description', 'le rider entre en wrapped sur une feature et en sort blind', 'tu entres en wrapped sur une feature et en sors en blind'),
    ('hs-bs-180', 'description', 'Le rider tourne', 'Tu tournes'),
    ('hs-fs-180', 'description', 'le rider prend une coupe côté talons et effectue', 'tu prends une coupe sur les talons et effectues'),
    ('ts-bs-180', 'description', 'Le rider prend une coupe côté orteils et tourne', 'Tu prends une coupe sur les pointes de pieds et tournes'),
    ('ts-fs-180', 'description', 'Le rider prend une coupe côté orteils et tourne', 'Tu prends une coupe sur les pointes de pieds et tournes'),
    ('ohh', 'description', 'où le rider attrape', 'où tu attrapes'),
    ('hoochie-glide', 'description', 'où le rider attrape', 'où tu attrapes'),
    ('wrapped', 'description', 'dans laquelle le rider passe', 'dans laquelle tu passes'),
    ('underflip', 'description', 'Le rider déroule le 180 puis bascule', 'Tu déroules le 180 puis bascules'),
    ('underflip', 'description', 'et réceptionne sur', 'et réceptionnes sur'),
    ('911', 'description', 'Le rider effectue un railey et tourne', 'Tu effectues un railey et tournes'),
    ('rewind', 'description', 'le rider initie une rotation dans un sens, puis renverse', 'tu inities une rotation dans un sens, puis renverses'),
    ('s-bend', 'description', 'où le rider effectue', 'où tu effectues'),
    ('tantrum', 'description', 'Le rider prend une coupe côté talons et bascule', 'Tu prends une coupe sur les talons et bascules'),
    ('ben-air', 'description', 'où le rider décolle', 'où tu décolles'),
    ('bell-air', 'description', 'où le rider appuie côté talons mais décolle', 'où tu appuies sur les talons mais décolles'),
    ('blind', 'description', 'Le rider complète sa figure', 'Tu complètes ta figure'),
    ('ole', 'description', 'de la tête du rider', 'de ta tête'),
    ('railey', 'description', 'derrière le rider', 'derrière toi'),
    ('railey', 'description', 'La corde tire le rider en', 'La corde te tire en'),
    ('ollie', 'description', 'Le rider frappe le tail sur l''eau puis glisse', 'Tu appuies sur le tail contre l''eau puis glisses'),
    ('ws-christ-air', 'description', 'Le rider attrape la board en indy et pousse ses pieds', 'Tu attrapes la board en indy et pousses tes pieds'),
    ('ws-fingerflip', 'description', 'Le rider initie la rotation du kickflip avec sa main', 'Tu inities la rotation du kickflip avec ta main'),
    ('ws-bs-kickflip', 'description', 'du rider', 'du corps'),
    ('ws-fs-kickflip', 'description', 'du rider', 'du corps'),
    ('ws-body-varial', 'description', 'du rider', 'du corps'),
    ('ws-shuvit', 'description', 'sous le corps du rider fixe', 'sous le corps, qui reste fixe'),
    ('ws-360-shuvit', 'description', 'sous le corps du rider fixe', 'sous le corps, qui reste fixe'),
    ('double-tantrum', 'tips', 'Rester groupé', 'Garder le corps groupé'),
    ('double-tantrum-to-blind', 'tips', 'Rester groupé', 'Garder le corps groupé'),
    ('double-ts-back-roll', 'tips', 'Rester groupé', 'Garder le corps groupé'),
    ('double-backroll', 'tips', 'Rester groupé', 'Garder le corps groupé'),
    ('moby-dick-7', 'tips', 'Reste groupé', 'Garde le corps groupé'),
    ('double-half-cab-roll', 'tips', 'Reste groupé', 'Garde le corps groupé'),
    ('back-mobe-7', 'tips', 'Reste groupé : à deux tours, toute ouverture du corps te', 'Garde le corps groupé : à deux tours, toute ouverture te'),
    ('underflip', 'tips', 'Monte le kicker bien groupé', 'Monte sur le kicker avec le corps bien groupé'),
    ('underflip-rewind', 'tips', 'Monte le kicker bien groupé', 'Monte sur le kicker avec le corps bien groupé'),
    ('hs-fs-900', 'tips', 'Reste compact du début à la fin : chaque ouverture du corps coûte', 'Garde le corps compact du début à la fin : chaque ouverture coûte'),
    ('bs-315', 'tips', 'Reste compact', 'Garde le corps compact'),
    ('ts-bs-1080', 'tips', 'Reste très compact', 'Garde le corps très compact'),
    ('ts-fs-1440', 'tips', 'reste verrouillé compact', 'garde le corps verrouillé, compact'),
    ('hs-fs-1440', 'tips', 'reste verrouillé', 'garde le corps verrouillé'),
    ('ts-bs-1440', 'tips', 'reste verrouillé', 'garde le corps verrouillé'),
    ('roll-to-blind', 'tips', 'rester compact', 'garder le corps compact'),
    ('ollie-180', 'tips_seated', 'pour rester compact et stable', 'pour une position compacte et stable'),
    ('seated-bs-boardslide', 'tips', 'Reste gainé et centré', 'Garde le buste gainé et centré'),
    ('seated-bs-360', 'tips', 'Reste gainé', 'Garde le buste gainé'),
    ('seated-fakie-bs-360', 'tips', 'Reste gainé', 'Garde le buste gainé'),
    ('krypt', 'tips_seated', 'finir aligné', 'finir dans l''axe'),
    ('rail-to-rail', 'tips', 'Réceptionne toi à plat et centré sur', 'Réceptionne-toi à plat, le poids centré sur'),
    ('press', 'tips', 'Revenir centré', 'Recentrer le poids'),
    ('ws-bigflip', 'tips', 'pose centré', 'pose avec le poids centré'),
    ('ws-bigger-spin', 'tips', 'pose centré', 'pose avec le poids centré'),
    ('ws-fs-kickflip', 'tips', 'Pose en switch, centré', 'Pose en switch, le poids centré'),
    ('ws-big-spin', 'tips', 'Repose-toi centré', 'Repose-toi avec le poids centré'),
    ('ws-varial-kickflip', 'tips', 'Repose-toi centré', 'Repose-toi avec le poids centré'),
    ('hs-fs-1260', 'tips', 'Si tu pars tiré vers l''intérieur', 'En départ vers l''intérieur'),
    ('ts-fs-1260', 'tips', 'Partir tiré vers l''intérieur', 'Un départ vers l''intérieur'),
    ('hs-fs-1440', 'tips', 'partir bien vertical', 'partir bien à la verticale'),
    ('ts-fs-1440', 'tips', 'partir vertical', 'partir à la verticale'),
    ('hs-bs-720', 'tips', 'tu resteras bloqué dessus', 'ton corps restera bloqué dessus'),
    ('hs-bs-1080', 'tips', 'tu resteras bloqué dessus', 'ton corps restera bloqué dessus'),
    ('s-bend', 'tips', 'Une fois sorti de l''eau', 'En sortant de l''eau'),
    ('s-bend', 'tips', 'Tu restes bloqué à l''envers', 'Tu restes à l''envers'),
    ('s-bend-to-blind', 'tips', 'Sois patient.', 'Prends ton temps.'),
    ('scarecrow', 'tips', 'reste grand jusqu''en haut', 'garde le corps étiré jusqu''en haut'),
    ('tootsie', 'tips', 'Reste bien accroupi', 'Garde les genoux bien fléchis'),
    ('pete-rose', 'tips', 'Plus tu restes petit', 'Plus ton corps reste groupé'),
    ('railey', 'tips_seated', 'rester connecté au cable', 'garder la tension du câble'),
    ('back-board', 'tips', 'te remettre droit', 'te redresser'),
    ('ts-railey', 'tips', 'tu finis assis jambes repliées', 'tu vas finir sur les fesses'),
    ('blind', 'tips', 'une fois posé', 'une fois la planche posée'),
    ('hs-bs-180', 'tips', 'monte le kicker', 'monte sur le kicker'),
    ('hs-fs-180', 'tips', 'monte le kicker', 'monte sur le kicker'),
    ('hs-bs-360', 'tips', 'monte le kicker', 'monte sur le kicker'),
    ('hs-fs-360', 'tips', 'monte le kicker', 'monte sur le kicker'),
    ('hs-fs-720', 'tips', 'monte le kicker', 'monte sur le kicker'),
    ('ts-fs-180', 'tips', 'monte le kicker', 'monte sur le kicker'),
    ('ts-fs-360', 'tips', 'monte le kicker', 'monte sur le kicker'),
    ('ts-fs-540', 'tips', 'monte le kicker', 'monte sur le kicker'),
    ('moby-dick', 'tips', 'Monte le kicker', 'Monte sur le kicker'),
    ('underwhirly', 'tips', 'Monter le kicker', 'Monter sur le kicker'),
    ('ts-313', 'tips', 'Coupe orteils progressive de trois secondes', 'Coupe progressive de trois secondes sur les pointes de pieds'),
    ('ts-bs-313', 'tips', 'Coupe orteils progressive', 'Coupe progressive sur les pointes de pieds'),
    ('ts-fs-1080', 'tips', 'Coupe orteils maximale et parfaitement lisse', 'Coupe maximale et parfaitement lisse sur les pointes de pieds'),
    ('ts-bs-1440', 'tips', 'Coupe orteils longue et lisse', 'Coupe longue et lisse sur les pointes de pieds'),
    ('ts-fs-1440', 'tips', 'Coupe orteils longue et lisse', 'Coupe longue et lisse sur les pointes de pieds')
  ) as v(slug, col, avant, apres)
  loop
    if r.col = 'description' then
      select description into texte from figures where slug = r.slug;
    else
      execute format('select array_to_string(%I, chr(10)) from figures where slug = $1', r.col)
        into texte using r.slug;
    end if;

    n := (length(texte) - length(replace(texte, r.avant, ''))) / length(r.avant);
    if n is distinct from 1 then
      raise exception '% (%) : « % » trouvé % fois, attendu 1', r.slug, r.col, r.avant, coalesce(n, 0);
    end if;

    if r.col = 'description' then
      update figures set description = replace(description, r.avant, r.apres) where slug = r.slug;
    else
      execute format(
        'update figures set %1$I = array(
           select replace(t, $1, $2) from unnest(%1$I) with ordinality as u(t, o) order by o
         ) where slug = $3', r.col)
        using r.avant, r.apres, r.slug;
    end if;
  end loop;
end
$maj$;

-- Contrôle visuel des fiches modifiées
select slug, description, tips, tips_seated
from figures
where slug in ('911', 'back-board', 'back-mobe-7', 'bell-air', 'ben-air', 'blind', 'bs-315', 'double-backroll', 'double-half-cab-roll', 'double-tantrum', 'double-tantrum-to-blind', 'double-ts-back-roll', 'hoochie-glide', 'hs-bs-1080', 'hs-bs-180', 'hs-bs-360', 'hs-bs-720', 'hs-fs-1260', 'hs-fs-1440', 'hs-fs-180', 'hs-fs-360', 'hs-fs-720', 'hs-fs-900', 'krypt', 'moby-dick', 'moby-dick-7', 'ohh', 'ole', 'ollie', 'ollie-180', 'osmosis', 'pete-rose', 'press', 'rail-to-rail', 'railey', 'rewind', 'roll-to-blind', 's-bend', 's-bend-to-blind', 'scarecrow', 'seated-bs-360', 'seated-bs-boardslide', 'seated-fakie-bs-360', 'tantrum', 'tootsie', 'ts-313', 'ts-bs-1080', 'ts-bs-1440', 'ts-bs-180', 'ts-bs-313', 'ts-fs-1080', 'ts-fs-1260', 'ts-fs-1440', 'ts-fs-180', 'ts-fs-360', 'ts-fs-540', 'ts-railey', 'underflip', 'underflip-rewind', 'underwhirly', 'wrapped', 'ws-360-shuvit', 'ws-big-spin', 'ws-bigflip', 'ws-bigger-spin', 'ws-body-varial', 'ws-bs-kickflip', 'ws-christ-air', 'ws-fingerflip', 'ws-fs-kickflip', 'ws-shuvit', 'ws-varial-kickflip')
order by slug;

commit;  -- ou rollback;
