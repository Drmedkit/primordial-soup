# Plan: de meercellige zee

Stand: 29 november 2026. Status: voorstel, nog niets gebouwd.

## Het doel

Wie meercellig wordt, komt nu in een wereld die eencellig blijft. Dit plan maakt van het
meercellige deel een tweede spel: rivalen worden ook lichamen, de zee biedt voedsel op
lichaamsschaal, en je lichaamsplan doet ertoe in een gevecht.

De speler moet na stap 6 van de reis drie dingen voelen:

1. Ik ben niet meer de enige reus.
2. Waar ik welke cel zet, maakt uit.
3. Er is weer iets om naartoe te werken.

## Waar het nu staat

- **Jouw lichaam** is één organisme met opgetelde cijfers. In het water is het één cirkel met
  één levensbalk. `grown` is een teller: de eerste N cellen van het plan zijn gegroeid.
- **Rivalen** komen niet verder dan een kolonie van vier gelijke cellen. Zonder kern zijn ze
  hooguit 8 hexen groot, met kern 30.
- **Het nichemodel** rekent voor jouw lichaam met je gemiddelde cel. Grootte en arbeidsdeling
  tellen daar niet mee.
- **De zee** heeft dezelfde wolken en dezelfde kleine prooi, hoe groot je ook bent.
- **De reis** eindigt bij stap 8: een lichaam van 15 cellen met 3 celtypes dat zich voortplant.

## De vijf ontwerpkeuzes

### 1. Eén lichaamsmodel voor jou en voor de rivalen

Een rivaal krijgt dezelfde gegevens als jij: celtypes en een plan (`multi`). Dan werken
tekenen, cijfers en de voorspelling vanzelf voor allebei, en blijft er één plek waar de
regels staan.

Rivalen ontwerpen hun plan niet hex voor hex. Ze krijgen een **recept**: welke celtypes, hoeveel
van elk, en een vorm. Vier vormen zijn genoeg om te beginnen:

| Vorm | Voor wie | Hoe het eruitziet |
|---|---|---|
| Mat | zonne-eters | plat, breed, drijft |
| Kluit | sulfide- en ijzereters | rond, dicht op elkaar |
| Bek | jagers | stekel- of slokcellen vooraan, zwemcellen achteraan |
| Sliert | grazers | een ketting die door wolken trekt |

Het recept muteert net als een bouwplan: een cel erbij, een celtype verschuiven, de vorm wisselen.

### 2. Een lichaam bestaat uit losse cellen

Dit is de grootste technische ingreep. Elke cel van een lichaam krijgt een eigen plek in het
water en een eigen levensbalk.

- **Een hap** doodt de cellen die geraakt worden, de buitenste eerst.
- **Wat losraakt valt af.** Zit een stuk niet meer vast aan de rest, dan is het weg.
- **Teruggroeien** gaat in de volgorde van het plan, met dezelfde balk als gewone groei.
- **De cijfers** tellen alleen levende cellen. Verlies je je groene cellen, dan maak je geen
  voedsel meer tot ze terug zijn.
- **Doodgaan** doet een lichaam pas als de laatste cel dood is of de energie op is.

Dat is voor een kind milder dan nu: je verliest eerst stukken, je kunt vluchten en herstellen.
Tegelijk doet het plan ertoe: pantsercellen buitenom, kwetsbare cellen binnenin.

In de code verandert `grown` van een teller in een lijst van levende cellen. Alles wat nu
"de eerste N cellen" neemt, gaat over die lijst.

### 3. Het model rekent met het hele lichaam

- **Biomassa in plaats van aantallen.** Een niche voedt een hoeveelheid cellen. Een soort van
  lichamen heeft daardoor minder individuen dan een soort van losse cellen.
- **Scores uit het hele lichaam.** Dezelfde celfysica als nu, maar over alle cellen, met de
  bonus voor arbeidsdeling erbij.
- **Wat een lichaam wint:** te groot om door een losse cel geslikt te worden, slikt zelf bijna
  alles, en specialisten werken tot 50% harder.
- **Wat het kost:** elk leven begint als één kwetsbare cel, voortplanten duurt langer, en per
  individu is veel meer eten nodig.

Zo blijven losse cellen bestaan naast lichamen, zoals in de echte zee.

### 4. Wanneer een rivaal een lichaam wordt

Dezelfde weg als jij: een kern, een bindmiddel, en dan de sprong. Het gebeurt als een nieuwe
tak, net als de eerste eukaryoten nu.

- Niet vóór generatie 8 en pas als er genoeg zuurstof is.
- Hooguit drie lichaamssoorten tegelijk, zodat de zee leesbaar blijft.
- In het water zwemmen ze in alle groeistadia rond. Jonge lichamen zijn prooi, volgroeide niet.

### 5. Een zee op lichaamsschaal

Nieuwe manieren om van te leven, die alleen een lichaam kan benutten:

- **Matten afgrazen.** Zonne-eters in matvorm zijn een voedselbron voor grazende lichamen.
- **Lichamen als prooi.** Een jager met een bek neemt happen uit andere lichamen.
- **Karkassen.** Een dood lichaam laat een grote wolk achter waar veel cellen van eten.
- **Rijkere wolken als je groot bent.** Uitgezoomd zie je meer zee; de wolken worden groter en
  voller, zodat een lichaam van vijftien cellen niet alleen van honger doodgaat.

## De bouwvolgorde

Elke fase is op zichzelf af, getest en uit te rollen.

### Fase 1: het model ziet je lichaam (klein)

- Nichescores uit het hele lichaam, biomassa in de boekhouding.
- Het rapport zegt wat je lichaam oplevert: "your body holds 40% of the sunlight here".
- **Je merkt:** je populatie reageert op je lichaamsplan, en rivalen passen zich aan een reus aan.
- **Test:** nieuwe regelcontroles, tien simulaties, de speelbot.

### Fase 2: jouw lichaam van losse cellen (groot)

- Levende-cellenlijst, raak per cel, happen, afvallen, teruggroeien.
- Het lichaam in beeld laat zien wat er ontbreekt.
- **Je merkt:** een jager bijt een stuk uit je, je vlucht, het groeit terug.
- **Test:** cijfers kloppen met de levende cellen, de voorspelling in de editor klopt nog,
  de speelbot haalt het einde, een oude save laadt.

### Fase 3: rivalen worden lichamen (groot)

- Recepten en vormen, de sprong als nieuwe tak, gedrag voor lichamen, groeistadia in het water.
- Ecosysteem en kaart tonen welke soorten lichamen zijn en hoe groot.
- **Je merkt:** het rapport meldt de eerste meercellige rivaal, en je komt hem tegen.
- **Test:** simulaties (hoe vaak en wanneer ontstaan ze), een naïeve zwemmer met een lichaam
  (hoe vaak dood, hoeveel cellen kwijt), telefoon en Chromebook op snelheid.

### Fase 4: de zee op lichaamsschaal (middel)

- Niches voor matten, lichaamsprooi en karkassen; wolken die meeschalen.
- **Je merkt:** een lichaam kan op meer dan één manier aan de kost komen.
- **Test:** een lichaam van 15 cellen overleeft op elk van de drie manieren, per moeilijkheid.

### Fase 5: de reis gaat verder (klein)

Drie nieuwe stappen na stap 8, plus een Codex-les over waarom groot zijn loont en wat het kost.

| Stap | Naam | Wat je doet |
|---|---|---|
| 9 | Lose a piece, live on | Overleef een hap en groei terug |
| 10 | Find your place | Houd als lichaam het grootste deel van één niche in een zee |
| 11 | Spread | Laat je lichaamssoort in drie zeeën leven |

Daarna: tips op het moment zelf, de gids voor AI-assistenten en de README.

## Eerst een proefstuk

Fase 2 en 3 zijn samen het hart, en ook het deel waar het mis kan gaan in gevoel. Ik zou daar
eerst één speelbaar stuk van maken op een proefadres: jouw lichaam van losse cellen, en één
rivaal in bekvorm die een hap uit je neemt. Dat laat zien of het goed voelt voordat de rest
erop gebouwd wordt.

## Wat er niet in zit

- Weefsels, organen en een stadium voorbij de microscoop. Dat is de stap hierna.
- Sturen op basis van waar je zwemcellen zitten. Leuk, maar los van dit plan te bouwen.
- Soorten van klasgenoten. Past er later goed bij: een lichaam is dan ook alleen een recept.
- Rivalen met een met de hand ontworpen plan.

## Risico's

- **Balans.** Alles is tot nu toe op bots afgesteld. Lichamen die happen nemen is precies
  waar een kind anders reageert dan een bot.
- **Snelheid.** Meer cellen in beeld en botsingen per cel. Ik houd een plafond aan (ongeveer
  70 lichaamscellen van rivalen in het water) en meet op een trage Chromebook-instelling.
- **Drukte in de editor.** Die is al vol. Dit plan voegt daar niets aan toe; alles nieuws
  zit in het water, het rapport en de kaart.
- **Saves.** Een save van nu moet blijven laden. Soorten krijgen er een recept bij; jouw
  lichaam krijgt de levende-cellenlijst pas in het water.

## Drie keuzes voor jou

1. **Hoe hard is een hap?** Mijn voorstel: je verliest cellen en nooit in één keer je leven.
   Het alternatief is dat het lichaam sterft als de eerste cel van het plan sterft; dat is
   strenger en spannender.
2. **Eindigt de reis bij stap 11, of loopt hij open door?** Mijn voorstel: drie stappen erbij
   en dan vrij spel, zoals nu na stap 8.
3. **Proefstuk eerst, of alles in één keer naar productie?** Mijn voorstel: het proefstuk
   eerst, omdat het gevoel hier belangrijker is dan bij de rivalen.
