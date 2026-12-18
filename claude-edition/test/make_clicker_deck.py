# python3 claude-edition/test/make_clicker_deck.py <out.pdf> - a lecture of bulleted lists under slide headings, with the lecturer's own questions in it: a
# «Clicker Question» slide (the question and its options A-D) whose answer is on the next slide («Correct Answer: B. …» and why), and a «Knowledge Check»
# slide with five options and its answer on the same slide. The bullets run to seven to nine words. Original text (water-quality testing), written for this test.
import sys
from reportlab.lib.pagesizes import landscape, A4
from reportlab.pdfgen import canvas
S = [
 ('Water Quality Testing', ['Lecture 6', 'Department of Environmental Science']),
 ('Learning Objectives', ['- List the duties of the sampling technician', '- Describe the main physical, chemical and biological tests']),
 ("The Technician's Role in Sampling", ['• Labelling every sample bottle with the site and time', '• Keeping samples cold during transport to the laboratory',
   '• Recording the weather and water level at collection', '• Rinsing the bottle three times with site water']),
 ('Physical Tests', ['• Temperature measured at the site with a probe', '• Turbidity shows how cloudy the water sample is',
   '• Colour compared against a standard platinum cobalt scale', '• Conductivity rises with the amount of dissolved salts']),
 ('Chemical Tests', ['• Dissolved oxygen falls as the water temperature rises', '• The pH of most rivers lies between six and eight',
   '• Nitrate above ten milligrams per litre is unsafe to drink', '• Hardness comes mainly from calcium and magnesium salts']),
 ('Clicker Question', ['Which test is run at the site because its value changes within minutes?', 'A. Hardness', 'B. Dissolved oxygen', 'C. Nitrate', 'D. Colour']),
 ('Answer', ['Correct Answer: B. Dissolved oxygen', 'Dissolved oxygen changes quickly once a sample is sealed, so it is read in the field with a probe.']),
 ('Biological Tests', ['• Coliform bacteria indicate contamination with sewage or manure', '• Membrane filtration counts the colonies grown on a filter',
   '• Mayfly larvae disappear from polluted streams with little oxygen']),
 ('Knowledge Check', ['A farm drain sample shows nitrate at fourteen milligrams per litre. What does it mean?', 'A. The water is too hard', 'B. The water is unsafe to drink',
   'C. The sample was kept too warm', 'D. The water has too little oxygen', 'E. The bottle was not rinsed', 'Answer: B. The water is unsafe to drink',
   'Nitrate above ten milligrams per litre must be reported as unsafe.']),
 ('Reporting Results', ['• Results are compared with the national drinking water limits', '• An unsafe result is reported to the health office the same day',
   '• Every report names the method and the laboratory used']),
 ('Thank You', ['Questions?']),
]
c = canvas.Canvas(sys.argv[1], pagesize=landscape(A4), invariant=1); W, H = landscape(A4)
for title, lines in S:
    c.setFont('Helvetica-Bold', 26); c.drawString(50, H - 80, title); y = H - 130
    for l in lines:
        c.setFont('Helvetica', 14); c.drawString(60, y, l); y -= 30
    c.showPage()
c.save(); print(sys.argv[1], len(S), 'slides')
