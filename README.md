# Campo International

De website van Campo International (Nootdorp) en de **Campo desk** erachter.

- **Website** (`/`): bewust discreet (Jan wil zijn niche houden): stekken en stammen voor kwekerijen en vakhandel, zonder herkomst, leveranciers, ritme, producten of maten; assortiment en prijzen alleen op aanvraag via een formulier **Prijslijst aanvragen** (komt in de desk als kans bij Nieuwe klanten, "via de website"; er gaat niets automatisch terug) en de pagina voor leveranciers. Zeven talen (`?lang=nl` enzovoort). De server vult de kop per bezoek (canonical, hreflang, deelplaatje `/img/delen.png`), met `robots.txt` en `sitemap.xml`.
- **Bestel-app** (`/app/`): Jans bestellingen van de week op zijn telefoon, te installeren op het beginscherm (PWA). Per klant grote − en + per plant (slaat zichzelf op), plant toevoegen, weghalen met ongedaan maken, "zelfde als vorige keer", een klant toevoegen, per plant wie wat vroeg, week wisselen. Zelfde inlog en API als de desk (`/api/week/bestellen`); er gaat niets naar buiten.
- **Campo desk** (`/desk/`): Jans week, van het telefoontje van de klant tot de factuur in zijn mail.

Uitgangspunt: **de desk leest, telt, verdeelt en zet klaar; Jan bestelt, keurt goed en verstuurt.** Er wordt niets automatisch besteld, gemaild of betaald.

## Het weekritme

| Dag | Pagina | Wat er gebeurt |
|---|---|---|
| do tot ma | **Overzicht** | Het **overzichtsblad** van de week, en de startpagina. Bovenaan in één regel wat nog **geen bestemming** heeft (in de loods of onderweg), of dat alles een bestemming heeft, met een schakelaar: *Leverancier → loods* en *Loods → klant*. Elke bestelling op weg naar de loods als één baan: leverancier → route naar Nootdorp → loods → **naar welke klanten** het gaat, met wat er netto vrij blijft. Bovenaan wat aandacht vraagt (oranje, rood), daaronder wat op schema loopt. Een klik op de bestelling geeft **alles**: het verzendbewijs zelf (de pdf, in de desk getekend, ook op de telefoon), Jans bestelling en de bevestiging, de regels met elk verschil, de inkooporder voor Exact, de route met het stoplicht en de volledige verdeling. De baan die open is, kleurt saliegroen met een brede streep links (groen, of oranje of rood als hij aandacht vraagt) en wat eronder openklapt, ligt op een witte kaart; de dichte banen blijven wit. Wat op Maandag is afgevinkt als binnen staat op **groen**. Omgedraaid, per regio (batchnummer) en per klant: waar zijn dozen vandaan komen, met zijn pakbon en factuur. |
| vrijdag | **Overzicht** | De verzendpapieren (factura comercial, packing list, AWB, fyto) worden gelezen. Dat is de **inkooporder voor Exact**: elke regel klaar, met het batchnummer als kostendrager; erin zetten doe je bij Maandag, stap 5. Twijfel staat naast het origineel. |
| maandag | **Maandag** | Vijf stappen, de stap die aan de beurt is staat open: 1 de **dollarkoers** van de week (dollars voor één euro); 2 **binnen**: per zending en regel staat wat Jan **bestelde** en wat de papieren zeggen (verschil in oranje, link naar de bestelling en papieren op het Overzicht), Jan past met − en + aan wat er echt binnen is (geteld en kapot) en vinkt de zending af, dan staat hij op het Overzicht op groen; "Lijst printen voor het tellen" geeft een **blad met wat er binnen moet zijn** (besteld, papieren, vakjes voor geteld en kapot); 3 **verdelen** (per regio en klant, en controleren in één): één compacte rij per klant met zijn regels als kleine blokjes, elk met een label van de leverancier (RC = Finca Río Claro, uitleg erboven), zoals de desk voorstelde, met wat hij mist in oranje. Een regel **sleept** Jan naar de klant waar hij heen moet of naar de loods en kiest hoeveel (zo splitst hij een regel); hij komt achteraan, de rest blijft op zijn plek. **Klant toevoegen** zet een klant in de lijst zonder planten; **Plant toevoegen** zet een plant die niet op de papieren stond op een zending (meteen naar een klant of vrij in de loods): een plant uit de geschiedenis (eerst wat die leverancier eerder stuurde, met week en prijs; ook wat niet meer in het assortiment is, dat komt er weer in) of een **nieuwe plant** (naam, maat, botanische naam, stuks per doos, inkoop- en verkoopprijs; op een demozending is hij ook demo); bovenaan zetten de **pijltjes** ← en → elke stap in Verdelen terug en weer opnieuw (ook Ctrl+Z en Ctrl+Shift+Z; database versie 10, `verdeel_stappen`: per stap de rijen die veranderden, voor en na; is er intussen iets anders aan die rijen veranderd, dan begint de geschiedenis opnieuw); bij elke regel staan meteen **− en + en het aantal** (ook te typen); een klik op de plant opent "verplaatsen" (naar een andere klant of de loods, alles of een deel); bovenaan staat het **slot** (database versie 11, `weken.slot_op`, `POST /api/week/weken/:maandag/slot`): **op slot verandert er niets** in Verdelen, niet door Jan (de server weigert elke stap, ook de pijltjes) en niet door het voorstel van de desk (dat schuift dan niet mee met een telling of bestelling); open verplaatst Jan alles, ook **nadat de pakbonnen gemaakt zijn**: een klant met een pakbon die akkoord is wijzigt hij zonder vraag en die pakbon gaat weer open (zelfde factuurnummer, daarna opnieuw akkoord bij stap 4); akkoord bij stap 4 zet het slot vanzelf dicht, een factuur in het demo-Exact haalt de desk daar dan weer uit; een factuur in het echte Exact of al verstuurd staat altijd vast; bij Binnen kan een zending ook terug naar "onderweg" als zijn dozen op pakbonnen staan die akkoord zijn (die gaan dan na een vraag weer open); een klik op de **naam van een klant** (of ⋯ → Bestelling verplaatsen) zet zijn hele bestelling of een deel in één keer naar een andere klant of de loods, en desgewenst ook van zijn bestelling af ("hij wil ze niet meer", zodat hij niet als tekort staat), met ongedaan maken (`POST /api/week/verdeling/verplaats-veel`); "Terug naar het voorstel" en "Eruit deze week" zitten in het menu (⋯) van de klant; onderaan klapt de **loods** open met wat vrij staat (ook te slepen, met een voorstel van de desk: wie die plant mist eerst). Op de telefoon is elke klant één regel tekst die openklapt. Vanaf de eerste wijziging is de verdeling van die plant van Jan en schuift de desk er niets meer aan (database versie 8, `verdeling_vast`); "Terug naar voorstel" geeft hem terug. Dan "Klopt" (staan er nog zendingen niet op binnen, dan noemt de desk ze en zet hij ze op Jans ja op binnen volgens de papieren), en de lijst voor de hal printen; 4 **pakbon en factuur**: per klant één pakbon die ook de factuur is, in euro met de koers van de week en met het **plantenpaspoort** (A soort, B registratie, C batchnummer, D herkomst), als concept in **Outlook** (pdf erbij, in de taal van de klant) of met "Open in Outlook" (.eml); alle pakbonnen onder elkaar met hun bedrag en het totaal, elke factuur klapt open, **Alles printen** (één pdf), **Stickers plantenpaspoort** (één sticker per factuur, 100 × 50 mm, met het paspoort van alles op die factuur; later rechtstreeks naar een stickerprinter) en in één keer in Outlook; 5 **Exact**, de enige plek waar iets in Exact gaat: elke factuur en inkooporder van de week (de inkooporders al vanaf vrijdag) als **boeking zoals in Exact** (dagboek, debiteur of crediteur, per regel grootboek, aantal, prijs, bedrag, btw-code en kostendrager), met wat Exact teruggeeft en of het klopt; plus de Excel met per factuurregel plantensoort, grootte, hoeveelheid, prijs per eenheid, plantenpaspoortnummer, klant en nog eens het plantenpaspoortnummer (kostendrager). |
| hele week | **Bestellen en relaties** | Deel Bestellen in drie stappen, in de volgorde van de week: **1 Telefoon** (noteren, per klant zijn regels), **2 Nog bellen** (vaste klanten die nog niet belden, met "Zelfde als vorige keer"), **3 Bestellen bij leveranciers** (per leverancier gevraagd tegen bestellen met het verschil, totalen die meelopen, een andere leverancier kiezen, Spaanse tekst). Klanten bellen. Jan noteert klant, product en dozen. Wie meestal belt en nog niet heeft, staat erbij met "zelfde als vorige keer" (deel Bestellen). |
| dinsdag | **Bestellen en relaties** | De desk telt op per product en per leverancier, met de bestelling in het Spaans om te kopiëren. "Ik heb besteld" maakt per leverancier een **zending** met het **batchnummer**: jaar, week, regio (`264901` = 2026, week 49, regio 01). Leveranciers uit dezelfde regio in dezelfde week delen het nummer; de regionummers (01 tot 04) staan bij Koppelingen. |
| altijd | **Bestellen en relaties** | Eén tab met een **slider** van acht delen, elk met in een paar woorden hoe het ervoor staat. Eerst **In één blad** (waar de tab mee opent; `GET /api/week/blad`): wat deze week **zonder bestemming** is, per plant over alle zendingen, met erachter aan wie je het geeft (eerst wie hem mist, dan wie hem deze week vroeg, dan wie hem in tien weken het meest kocht; met zijn telefoon) en **Geef** (zet de dozen meteen bij die klant in Verdelen, `POST /api/week/verdeling/geef`, een stap die de pijl ← terugzet; met Verdelen op slot gaat er niets weg), de **beste deals** (meeste marge eerst), per leverancier het **risico bij ontvangst** van zijn zending naast zijn **score**, en de **prijsschommelingen** (de mand planten over een jaar en de planten die het meest bewogen). Daarna **Bestellen** (telefoon en bestelling per leverancier), **Deals** (aanbod en dozen zonder koper, één op één gekoppeld aan vaste kopers, "Deal rond"), **Nieuwe klanten** (en leveranciers), **Vervoer** (het weer op elke luchthaven de komende week, tropische stormen, de meldingen over de route (de enige plek om ze te maken en op opgelost te zetten), drukke vrachtweken; de zendingen met hun licht staan op het Overzicht), **Leveranciers** en **Klanten** onder de loep (scores uit wat er echt gebeurde), en **Planten** (prijzen en trend). |
| altijd | **Controle** | Vier delen achter een slider. **Regels**: wat mag niet en wat mag wel (invoer, plantenpaspoort, factuur en btw, Exact, bewaren, de afspraken van Campo), per regel wat de desk in zijn eigen gegevens ziet. **Exact**: de desk zet facturen en inkooporders na Jans akkoord in Exact bij Maandag stap 5 (één boeking per stuk, het batchnummer als kostendrager); deze controle leest alleen terug, met per week een knop naar stap 5 voor wat nog openstaat, en legt het naast de desk (bedrag, debiteur, kostendrager, btw, datum). Bron: Exact Online, een export uit Exact (Excel of CSV), of in de demo een nagebootst Exact met vier fouten expres. **Archief**: elk papier per jaar, maand en week in mappen (bestelling, bevestiging, verzendbewijs, pakbon met factuur, aanbod, Excel voor Exact), per week of per jaar als zip. **Database**: de grote Excel (nu ook met het blad Planten), het jaar in cijfers, lijsten van planten, klanten, leveranciers, batches en facturen, en een back-up van de hele database als CSV per tabel. |

Verder: **Koppelingen** (Outlook, Exact met de codes van de administratie, de gegevens op de pakbon zoals het B-nummer en de IBAN, regio's) en **Zo werkt het**.

**Elke stap dezelfde balk.** Bovenaan Koers, Binnen, Verdelen, Pakbon en factuur en Exact staan ← en → (de laatste stap in dat deel terug of opnieuw) en een slot (op slot verandert er in dat deel niets, ook niet via de server). De stappen staan per deel in `verdeel_stappen.deel`, de sloten in `weken.sloten` (Verdelen houdt `weken.slot_op`); `POST /api/week/weken/:maandag/delen/:deel/terug|vooruit|slot`. Bij Binnen ook **+ Levering** (een zending die niet op de lijst stond, of meer van een leverancier: telt als binnen met Besteld 0, `POST /api/week/weken/:maandag/levering`) en per zending **+ Plant**. Binnen terugzetten weigert alleen voor dozen op een pakbon die akkoord is. Database versie 13.

**Opnieuw doen.** Bovenaan Maandag zet "Opnieuw doen" de week weer open vanaf Binnen, Verdelen of alleen Pakbon en factuur (`POST /api/week/weken/:maandag/opnieuw`): pakbonnen die akkoord zijn gaan weer open (zelfde nummer, uit het demo-Exact), de verdeling is weer niet nagekeken en het slot gaat open, en vanaf Binnen staan de zendingen weer op nog niet binnen (tellingen blijven). Wat verstuurd is of in het echte Exact staat, blijft vast.

**Eén plek per functie.** Pakbonnen maken, printen en in Outlook zetten: Maandag stap 4; één pakbon (akkoord, pdf, mail, heropenen): de pakbon zelf (`#/pakbon/<klant>`, via stap 4). Iets in Exact zetten (facturen en inkooporders): alleen Maandag stap 5; Controle leest alleen. Een bestelling met zijn papieren en twijfels: het Overzicht. Meldingen over de route: Vervoer. Op tijd per leverancier: de leverancier zelf. De tab Pakbonnen en facturen is weg (het oude adres komt uit bij stap 4); de ideeën achter wat er weg is staan in het document "Campo desk: ideeën voor later".

De code van het weekritme staat in `src/week/` (database: `src/schema-3-week.sql` tot en met `src/schema-11-slot.sql`; Exact in `src/exact.js`) en de schermen in `public/desk/views/`.

### Het stoplicht: komt het maandag binnen

`src/week/risk.js` bekijkt per zending:

- **eigen signalen**: bevestiging of verzendbewijs later dan normaal, een twijfel op de papieren, een leverancier die vaker te laat is, een overstap;
- **meldingen van Jan**: een staking, as boven een luchthaven, een weg dicht (met hoeveel uur later het wordt);
- **de kalender**: kerst, Valentijn en Moederdag maken de vrachtvliegtuigen vol;
- **het weer**: de verwachting van MET Norway (vrij te gebruiken, ook zakelijk) voor elke luchthaven op de route, op de dag dat de dozen er zijn, en voor Nootdorp op maandag;
- **stormen**: de actieve tropische stormen van het Amerikaanse orkaancentrum (NHC) in de buurt van een luchthaven op de route.

Naar buiten gaan alleen de coördinaten van de luchthavens. Is een bron niet bereikbaar, dan zegt de desk dat en tellen de andere signalen gewoon. Groen: niets in de weg. Oranje: let op. Rood: echt een probleem.

### De analyse van klanten en leveranciers

`src/week/partners.js` rekent over het laatste half jaar. Leveranciers: op tijd in de loods, bevestigt wat je bestelt, stuurt wat hij bevestigt, telling klopt, uitval, papieren op tijd, prijs tegen de standaard. Klanten: trouw, omzet, groei (het seizoen eruit gehaald: het aandeel in de omzet tegen het halfjaar ervoor), marge, betalen, hoeveel producten. Daarnaast de goede deals en de voorstellen voor nieuwe klanten en leveranciers. Wanneer een klant betaalde komt straks uit Exact; tot die tijd kan Jan het bij de klant aanvinken.

De planten (`plantStats`): per week de gewogen inkoopprijs per stuk uit de verzendbewijzen en de verkoopprijs uit de pakbonnen. De prijsindex houdt de mand planten gelijk (de hoeveelheden van het jaar), zodat een week met meer dure maten de index niet laat springen. Per plant: laatste 4 weken tegen 13 weken eerder en tegen een jaar terug, de marge, de vraag met het seizoen eruit, en wat opvalt (bijvoorbeeld: inkoop omhoog terwijl de verkoopprijs gelijk bleef, met hoeveel de lijstprijs omhoog moet om de oude marge te houden).

De originelen (pdf) tekent de desk zelf met pdf.js, dat met `unpdf` al op de server staat (`/desk/vendor/pdf.mjs`); er komt niets van buiten.

## Variabelen in Railway

| Variabele | Nodig | Wat |
|---|---|---|
| `DATABASE_URL` | ja | De Postgres van Railway (koppel de Postgres-service). |
| `DESK_PASSWORD` | ja | Het wachtwoord van de desk. Zonder staat inloggen uit. |
| `XAI_API_KEY` | nee | AI-lezen met Grok. `XAI_MODEL` kiest een model. |
| `IMAP_HOST`, `IMAP_USER`, `IMAP_PASS` | nee | De factuurmailbox (alleen lezen, `IMAP_PORT` standaard 993). `MAIL_MINUTEN` = hoe vaak (standaard 3). `EMAIL_*`-variabelen worden nooit gelezen. Weigert de server de inlog, dan stopt de desk tot de gegevens zijn aangepast. |
| `WHATSAPP_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | nee | WhatsApp Cloud API (Meta). De webhook staat op `/api/whatsapp/webhook`. |
| `INDEXEREN` | nee | `ja` = zoekmachines mogen de website opnemen (pas aanzetten op het echte domein). Anders staat overal noindex en weigert robots.txt alles. |
| `SITE_URL` | nee | Het vaste adres van de website, bijvoorbeeld `https://www.campointernational.nl` (voor canonical, hreflang en het deelplaatje). Zonder: het adres waarop de bezoeker binnenkomt. |
| `DEMO_DATA` | nee | `uit` = geen voorbeelddata aanmaken bij een lege database. `DEMO_OPNIEUW=ja` maakt een database met alleen demo-data opnieuw. |
| `CAMPO_TZ` | nee | Tijdzone, standaard Europe/Amsterdam. |
| `WERELD` | nee | `uit` = het weer en de stormen niet ophalen (de eigen signalen en meldingen tellen wel). |
| `EXACT_CLIENT_ID`, `EXACT_CLIENT_SECRET` | nee | Exact Online (een eigen app in het Exact App Center, redirect-URI `https://<site>/api/exact/terug`). Daarna bij Koppelingen op Koppel Exact en de codes invullen. `EXACT_BASE` alleen voor een ander Exact-land. |
| `WEER_CONTACT` | nee | Contact in de User-Agent naar MET Norway (hun voorwaarde), standaard info@campointernational.nl. |

## Lokaal draaien

```bash
npm install
npm run dev      # start een tijdelijke Postgres en de server op http://localhost:8080
npm run check    # syntaxcontrole van alle bestanden
```

Lokaal is het desk-wachtwoord `campo`.

## Demo-data

Bij een lege database (of een database met alleen oude demo-data) maakt de desk een verzonnen wereld: drie leveranciers in Costa Rica en Guatemala, hockeysticks, stammen en stekken, negen klanten (zo'n zes per week) en ruim een jaar afgeronde weken. De huidige week staat waar Jans week staat: besteld, bevestigd, verzendpapieren binnen, maandag nog te doen. Elke vrijdag schuift de demo een week op (alleen zolang alles demo is). Weghalen: Desk → Koppelingen → Demo-data verwijderen.

## Mappen

```
server.js            Express: website, desk, API
src/                 database (schema*.sql, db.js), inloggen, Outlook, pdf
src/week/            het weekritme: model, verdelen, pakbon en plantenpaspoort, Excel, demo
src/ingest/          mail, WhatsApp, pdf- en AI-lezen, verwerken
public/index.html    de website
public/desk/         de desk (losse ES-modules, geen build-stap)
```
