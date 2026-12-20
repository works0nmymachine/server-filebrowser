# Matrix Cloud 0.1
Een zelfstandige, lokale File Browser met gedeeld kladblok en fotoviewer.

## Installatie op Matrix (Ubuntu, Docker Compose v2 en systemd)

1. Maak een backup van de bestaande data en Matrix Transfer-state.
2. Werk de bestaande repository bij en start de installer als gewone gebruiker die eigenaar is van de data (de installer gebruikt sudo voor Docker ).
   ```bash
   cd ~/server-filebrowser
   git pull --ff-only
   bash switch-matrix-cloud.sh
   cd matrix-cloud
   ```
   De installer leest de datamap en het LAN-adres uit de bestaande Compose-configuratie als die beschikbaar is. Controleer de voorgestelde waarden en bevestig met Enter. De installer koppelt de oorspronkelijke datamap aan Docker en test de daadwerkelijke uitvoeringblokkade voor open toegang vanaf het eigen LAN-subnet. Het bestaande datapad, de inhoud, eigenaars en oude container worden niet gewijzigd.
3. Controleer:
   ```bash
   sudo docker compose ps
   sudo docker compose logs --tail=80
   ```
   De app weigert op te starten als de seccomp- of no_new_privs-blokkade ontbreekt. Snap Docker kan bind-mountvlaggen verliezen. Het dashboard toont daarom de echte status van de aanvullende noexec-vlag.
4. Gebruik het lokale HTTPS-adres dat de installer toont. Het nieuwe zelfondertekende certificaat moet eerst vertrouwd worden. Vergelijk daarvoor de SHA256-vingerafdruk met de uitvoer op je eigen server. Gebruik desgewenst een eigen geldig TLS-certificaat met passend IP-SAN (bestanden tls/cert.pem en tls/key.pem). Gebruik geen publieke port forwarding. Beperk ook toegang op je netwerkrouter of host-firewall tot het bedoelde netwerk. Docker-poortpublicatie kan gewone UFW-regels omzeilen.
5. Open de app rechtstreeks zonder inloggen. Iedereen op het ingestelde subnet kan bestanden lezen, wijzigen en verwijderen en algemene app-instellingen aanpassen. Controleer Beheer → Beveiliging, upload een onschadelijk tekstbestand, bekijk foto's en open NoteApp op twee apparaten.
6. Na de overstap verwijst de oude HTTP-poort 3923 naar de nieuwe HTTPS-interface. De oude service is vervangen door een redirect zonder datatoegang. De oorspronkelijke configuratie staat in compose.legacy.yaml. Verwijder de oude database niet. Zorg dat andere services de uploadmap nooit als code-, plug-in-, cron- of webrootmap gebruiken.

## Bediening
- Bestanden / Bewerken / Weergave zijn gegroepeerde dropdowns. Mobiel toont één menu. De drie puntjes naast een bestand openen de acties.
- Upload één of meerdere bestanden, maak mappen, upload een nieuwe map inclusief bestanden, hernoem, verplaats, kopieer bestanden, verwijder bestanden of lege mappen, download. Bestaande bestanden worden nooit overschreven via upload of kopiëren.
- NoteApp toont één gedeelde platte tekst voor alle apparaten, met automatische opslag, synchronisatie elke twee seconden, laatst bevestigde lokale kopie en tien versies. Bij gelijktijdige wijzigingen wordt een versieconflict getoond. De tekst staat in de aparte SQLite database en is als notepad.txt te downloaden. Bij offline gebruik blijft een geopende editor beschikbaar, maar sluit het tabblad niet met niet-opgeslagen tekst.
- Preview voor JPEG/PNG/WebP/GIF. Swipe bij normale zoom naar vorige/volgende, pinch of dubbel tik om te zoomen, bij zoom slepen. Miniaturen, muiswielzoom, pijltjestoetsen, Escape en volledig scherm. Andere bestandstypen, inclusief SVG/HTML/scripts, worden alleen als download aangeboden.
- Beheer bevat opslag- en fotovoorkeuren, de uploadlimiet, en de zichtbare uitvoeringstatus. Alle apparaten op het lokale subnet delen dezelfde opslag. Een bezoeker kan de uitvoeringstatus niet wijzigen vanuit de webinterface.

## Beveiliging en grenzen
- Non-root, alle Linux capabilities verwijderd, geen privilege-escalatie (PR_SET_NO_NEW_PRIVS vóór requests, ook onder Snap Docker), read-only root filesystem, geen Docker socket, beperkte writable volumes, HTTPS, binding op het lokale LAN-IP, controle van het werkelijke bron-IP (geen proxyheaders) en controle van de herkomst van muterende browserrequests.
- Seccomp met TSYNC blokkeert execve en execveat in het serverproces vóór requests worden toegelaten. Geen shell, interpreter-API of uploadhooks. Uploads hebben modus 0600. De server accepteert alleen gewone bestanden en mappen. Landlock blokkeert daarnaast uitvoering wanneer het kernel- en containerprofiel dit toestaan. De noexec-mount is optioneel en wordt apart weergegeven.
- Bestandsnamen worden per padcomponent gecontroleerd. De server volgt geen symlinks, accepteert geen hardlinked bestanden of speciale bestandsobjecten en gebruikt atomische tijdelijke bestanden zonder overschrijven.
- Een interpreter kan bestanden op een noexec mount nog lezen. Matrix Cloud heeft geen interpreter- of uitvoerfunctie. Andere hostservices kunnen via de oorspronkelijke opslaglocatie bestanden lezen of uitvoeren. Houd de opslag daarom gescheiden van alle uitvoerbare code en stop de oude browser na verificatie. Geen absolute garantie tegen alle nog onbekende kwetsbaarheden.
- Het installatieprogramma gebruikt het UID/GID van de huidige gebruiker om bestaande rechten te behouden. Het past bestaande rechten niet recursief aan. Bestanden die daardoor niet toegankelijk zijn, moeten gericht door de hostbeheerder worden gecontroleerd.
- Er is voorlopig geen prullenbak of recursieve verwijdering, mapkopie, publieke sharelinks of bestaande gebruikersimport. Verwijderen van normale bestanden is definitief. De app is lokaal bedoeld.
- Fotocache is een beperkte in-memory browsercache per tabblad, geen permanente servercache. Miniaturen worden in de browser gemaakt. Grote foto's kunnen daardoor meer geheugen gebruiken dan de cachelimiet alleen.
- Gebruik een aparte backup voor state/matrix.db (stop de nieuwe app tijdelijk bij een gewone bestandskopie) en voor de originele opslag. Bewaar TLS-privésleutels privé.

## Testen en onderhoud
API-tests met tijdelijke opslag in Linux: installeer requirements en httpx, voer als niet-root `python3 test_api.py` uit. Deze test controleert echte exec blokkade, LAN-toegang, upload, collision, file download, afbeeldingsheader, symlinks, paden, verplaatsen, en versieconflicten. JavaScript en Bash kunnen met `node --check static/app.js` en `bash -n install.sh` worden gecontroleerd.
Docker build en echte mobiele/desktop browseracceptatie moeten op Matrix of een geschikte testmachine worden uitgevoerd. Dit is een eerste versie zonder externe beveiligingsaudit. Beheer regelt app-instellingen, maar host opslag, updates en TLS blijven bewust serverbeheer.

## Updates
```bash
cd ~/server-filebrowser
git pull --ff-only
sudo docker compose up -d --build --wait
```
State, certificaten en lokale configuratie vallen buiten Git.
