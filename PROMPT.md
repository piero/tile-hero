Devo calcolare la quantità di piastrelle da acquistare, per coprire il pavimento o i muri delle stanze.


Fai un'applicazione web, anche distribuibile come desktop con TinyJS (vedi `~/code/singing-narwhal/`),
per disegnare il layout delle piastrelle per la porzione di stanza che mi interessa (pavimento, pareti).

Le piastrelle posso avere varie forme: quadrate, rettangolari, esagonali.
Una sezione è la Libreria delle piastrelle, dove posso specificare quali piastrelle sono
disponibili: forma, misure dei lati, colore, spessore, marca, modello, quante piastrelle ci sono in una confezione.

Una sezione è l'elenco delle stanze, in cui ogni stanza
- è identificata da un nome
- ha le misure di ciascun lato
- ha un editor in cui posso modificare forma, lati e angoli: inserendo misure oppure trascinando i vertici



Nell'editor per il layout delle piastrelle, posso decidere di combinare piastrelle con forma diversa:
per esempio, il bordo della stanza con piastrelle quadrate e il centro con piastrelle esagonali.
L'editor deve quindi considerare che le piastrelle possano essere tagliate, in modo da poter essere disposte lungo il bordo della stanza o in adiacenza con piastrelle di forma diversa.


Il layout è una griglia, costruita in base alla forma delle piastrelle che voglio inserire, e che andrò a riempire con le piastrelle scelte dalla Libreria.

Chiedimi se qualcosa non è chiaro.
