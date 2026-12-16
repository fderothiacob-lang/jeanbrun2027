"""
Modèle Excel de grille de prix, à remplir à partir d'une grille transmise par un promoteur
puis à déposer dans l'administration du site (section « Grilles de prix des promoteurs »).

    python3 scripts/modele-grille.py test/fixtures/flux/modele-vide.xlsx && node scripts/embarquer-modele.js

Les intitulés de la feuille « Lots » sont ceux que reconnaît src/scraper/flux-lecture.js :
ne pas les modifier sans vérifier la lecture (npm test).
"""
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.comments import Comment
from openpyxl.worksheet.datavalidation import DataValidation

sortie = sys.argv[1] if len(sys.argv) > 1 else "Modele grille de prix Jeanbrun2027.xlsx"
LIGNES = 500  # lignes préparées pour la saisie

MARINE, BLEU_PALE, SAISIE, GRIS = "1B2A4A", "DCE6F2", "FFF7D6", "66768C"
police = lambda **k: Font(name="Arial", **{"size": 10, **k})
fin = Side(style="thin", color="C9D3E0")
cadre = Border(left=fin, right=fin, top=fin, bottom=fin)

# (intitulé exact, largeur, obligatoire, format attendu, exemple, format de cellule)
COLONNES = [
    ("Programme", 28, True, "Nom du programme, identique sur chaque ligne du même programme", "Les Jardins de la Seine", "@"),
    ("Ville", 20, True, "Commune du programme", "Rueil-Malmaison", "@"),
    ("Code postal", 12, True, "5 chiffres (le zéro initial est conservé)", "92500", "@"),
    ("Lien de la fiche programme", 40, False, "Adresse complète de la page du programme chez le promoteur (https://…). Sans lien, le visiteur est dirigé vers l'accueil du site du promoteur", "https://www.lnc.fr/…", "@"),
    ("Livraison", 18, False, "Trimestre et année, ou date", "3e trimestre 2028", "@"),
    ("N° de lot", 12, False, "Référence du lot chez le promoteur (recommandé : permet de suivre les prix d'une grille à l'autre)", "B204", "@"),
    ("Typologie", 12, True, "Studio, T1, T2, T3, T4 ou T5 (liste de choix)", "T2", "@"),
    ("Surface habitable (m²)", 14, True, "Nombre, avec ou sans décimales", 43.24, "0.00"),
    ("Étage", 9, False, "RDC, 1, 2…", "2", "@"),
    ("Surface extérieure (m²)", 14, False, "Balcon, terrasse, loggia ou jardin", 8.5, "0.00"),
    ("Prix TTC (€)", 14, True, "Prix de vente TTC affiché sur la grille, au taux de TVA de la colonne suivante", 249000, '#,##0" €"'),
    ("Taux de TVA", 11, False, "20 % (par défaut si vide), 10 %, 7 % ou 5,5 % (liste de choix)", "20 %", "@"),
    ("Statut", 13, False, "Disponible si vide. Les lots optionnés, réservés ou vendus ne sont pas publiés", "Disponible", "@"),
]

wb = Workbook()

# ---------- feuille de saisie ----------
ws = wb.active
ws.title = "Lots"
for j, (titre, largeur, obligatoire, aide, _, fmt) in enumerate(COLONNES, start=1):
    c = ws.cell(row=1, column=j, value=titre)
    c.font = police(bold=True, color="FFFFFF")
    c.fill = PatternFill("solid", fgColor=MARINE if obligatoire else "3D5A80")
    c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    c.border = cadre
    c.comment = Comment(("Obligatoire. " if obligatoire else "Facultatif. ") + aide, "Jeanbrun2027")
    ws.column_dimensions[c.column_letter].width = largeur
    for i in range(2, LIGNES + 2):
        cel = ws.cell(row=i, column=j)
        cel.number_format = fmt
        cel.font = police()
        cel.fill = PatternFill("solid", fgColor=SAISIE)
        cel.border = cadre
ws.row_dimensions[1].height = 36
ws.freeze_panes = "B2"
ws.auto_filter.ref = f"A1:{ws.cell(row=1, column=len(COLONNES)).column_letter}{LIGNES + 1}"

# ---------- listes de choix (feuille masquée) ----------
li = wb.create_sheet("Listes")
for j, (titre, valeurs) in enumerate([("Typologie", ["Studio", "T1", "T2", "T3", "T4", "T5"]),
                                      ("Taux de TVA", ["20 %", "10 %", "7 %", "5,5 %"]),
                                      ("Statut", ["Disponible", "Optionné", "Réservé", "Vendu"])], start=1):
    li.cell(row=1, column=j, value=titre).font = police(bold=True)
    for i, v in enumerate(valeurs, start=2):
        li.cell(row=i, column=j, value=v).font = police()
li.sheet_state = "hidden"

def liste(colonne_lots, plage, message):
    dv = DataValidation(type="list", formula1=plage, allow_blank=True, showErrorMessage=True,
                        errorTitle="Valeur non prévue", error=message)
    ws.add_data_validation(dv)
    dv.add(f"{colonne_lots}2:{colonne_lots}{LIGNES + 1}")

liste("G", "=Listes!$A$2:$A$7", "Choisissez Studio, T1, T2, T3, T4 ou T5.")
liste("L", "=Listes!$B$2:$B$5", "Choisissez 20 %, 10 %, 7 % ou 5,5 %.")
liste("M", "=Listes!$C$2:$C$5", "Choisissez Disponible, Optionné, Réservé ou Vendu.")
for col, mini, maxi, msg in [("H", 9, 250, "Surface habitable entre 9 et 250 m²."),
                            ("J", 0, 500, "Surface extérieure entre 0 et 500 m²."),
                            ("K", 40000, 5000000, "Prix TTC entre 40 000 € et 5 000 000 €.")]:
    dv = DataValidation(type="decimal", operator="between", formula1=str(mini), formula2=str(maxi), allow_blank=True,
                        showErrorMessage=True, errorTitle="Valeur hors bornes", error=msg)
    ws.add_data_validation(dv)
    dv.add(f"{col}2:{col}{LIGNES + 1}")
dv = DataValidation(type="textLength", operator="equal", formula1="5", allow_blank=True, showErrorMessage=True,
                    errorTitle="Code postal", error="Le code postal compte 5 chiffres.")
ws.add_data_validation(dv)
dv.add(f"C2:C{LIGNES + 1}")

# ---------- consignes, légende et exemple ----------
co = wb.create_sheet("Consignes")
co.column_dimensions["A"].width = 28
co.column_dimensions["B"].width = 13
co.column_dimensions["C"].width = 70
co.column_dimensions["D"].width = 26
co["A1"] = "Grille de prix d'un promoteur : mode d'emploi"
co["A1"].font = police(bold=True, size=14, color=MARINE)
etapes = [
    "1. Saisissez une ligne par lot disponible dans la feuille « Lots » (cellules jaunes), en répétant le programme, la ville et le code postal sur chaque ligne.",
    "2. Les colonnes à en-tête bleu foncé sont obligatoires ; les autres sont facultatives mais améliorent la présentation.",
    "3. Ne modifiez pas les intitulés de la ligne 1 : ils servent à reconnaître les colonnes. Vous pouvez laisser des colonnes facultatives vides.",
    "4. Enregistrez au format Excel (.xlsx), puis déposez le fichier dans l'administration du site, section « Grilles de prix des promoteurs ».",
    "5. Indiquez la date de la grille au dépôt : l'offre reste en ligne 15 jours après cette date. Déposez une nouvelle grille pour la prolonger.",
    "6. Une nouvelle grille remplace entièrement la précédente : les lots qui n'y figurent plus sont retirés du site.",
    "Lots écartés automatiquement : statut optionné, réservé ou vendu ; maisons, parkings et commerces ; programmes BRS ou PSLA ; T4 et plus ; prix au-delà de 300 000 € TTC (à TVA 20 %).",
]
for i, t in enumerate(etapes, start=3):
    co.cell(row=i, column=1, value=t).font = police(color="333333")
    co.merge_cells(start_row=i, start_column=1, end_row=i, end_column=4)
    co.cell(row=i, column=1).alignment = Alignment(wrap_text=True, vertical="top")
    co.row_dimensions[i].height = 28

r0 = 3 + len(etapes) + 1
for j, t in enumerate(["Colonne", "Obligatoire", "Contenu attendu", "Exemple"], start=1):
    c = co.cell(row=r0, column=j, value=t)
    c.font = police(bold=True, color="FFFFFF")
    c.fill = PatternFill("solid", fgColor=MARINE)
    c.border = cadre
for i, (titre, _, obligatoire, aide, exemple, fmt) in enumerate(COLONNES, start=r0 + 1):
    valeurs = [titre, "oui" if obligatoire else "non", aide, exemple]
    for j, v in enumerate(valeurs, start=1):
        c = co.cell(row=i, column=j, value=v)
        c.font = police(bold=(j == 1))
        c.border = cadre
        c.alignment = Alignment(wrap_text=True, vertical="top")
        if j == 4:
            c.number_format = fmt
            c.fill = PatternFill("solid", fgColor=BLEU_PALE)
    co.row_dimensions[i].height = 30 if len(aide) > 70 else 16

r1 = r0 + len(COLONNES) + 2
co.cell(row=r1, column=1, value="Un exemple de lignes remplies figure dans la feuille « Exemple » (elle n'est pas lue au dépôt).").font = police(italic=True, color=GRIS)
co.cell(row=r1 + 1, column=1, value="Source des règles : configuration du site Jeanbrun2027 (périmètre T1 à T3, 300 000 € TTC au plus ; validité des grilles 15 jours).").font = police(italic=True, color=GRIS, size=9)

# ---------- exemple, même mise en page que « Lots » ----------
ex = wb.create_sheet("Exemple")
EXEMPLES = [
    ["Les Jardins de la Seine", "Rueil-Malmaison", "92500", "https://www.lnc.fr/…", "3e trimestre 2028", "B204", "T2", 43.24, "2", 8.5, 249000, "20 %", "Disponible"],
    ["Les Jardins de la Seine", "Rueil-Malmaison", "92500", "https://www.lnc.fr/…", "3e trimestre 2028", "B001", "Studio", 21.5, "RDC", None, 168000, "20 %", "Disponible"],
    ["Les Jardins de la Seine", "Rueil-Malmaison", "92500", "https://www.lnc.fr/…", "3e trimestre 2028", "B305", "T3", 64.1, "3", 12, 298000, "20 %", "Réservé"],
]
for j, (titre, largeur, obligatoire, _, _, fmt) in enumerate(COLONNES, start=1):
    c = ex.cell(row=1, column=j, value=titre)
    c.font = police(bold=True, color="FFFFFF")
    c.fill = PatternFill("solid", fgColor=MARINE if obligatoire else "3D5A80")
    c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    c.border = cadre
    ex.column_dimensions[c.column_letter].width = largeur
    for i, ligne in enumerate(EXEMPLES, start=2):
        v = ex.cell(row=i, column=j, value=ligne[j - 1])
        v.font = police()
        v.number_format = fmt
        v.fill = PatternFill("solid", fgColor=BLEU_PALE)
        v.border = cadre
ex.row_dimensions[1].height = 36
ex.cell(row=len(EXEMPLES) + 3, column=1, value="Le lot B305, réservé, ne sera pas publié. Saisissez vos lots dans la feuille « Lots », pas ici.").font = police(italic=True, color=GRIS)

# ---------- impression : paysage, une page en largeur ----------
for f in (ws, co, ex):
    f.page_setup.orientation = "landscape"
    f.page_setup.paperSize = f.PAPERSIZE_A4
    f.page_setup.fitToWidth = 1
    f.page_setup.fitToHeight = 0
    f.sheet_properties.pageSetUpPr.fitToPage = True
ws.print_title_rows = "1:1"

wb.move_sheet("Listes", offset=len(wb.sheetnames) - 1 - wb.sheetnames.index("Listes"))  # feuille masquée en dernier
wb.active = 0
wb.save(sortie)
print(sortie)
