from pathlib import Path
import sys,numpy as np
from PIL import Image
p=Path(sys.argv[1])
frames=sorted(p.glob('*.png'))
sheet=Image.new('RGB',(7*144,256))
for j,i in enumerate(np.linspace(0,len(frames)-1,7).round().astype(int)):
 sheet.paste(Image.open(frames[i]).resize((144,256)),(144*j,0))
sheet.save(str(p)+'-review.png')
