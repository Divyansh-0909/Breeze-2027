from pathlib import Path
import numpy as np
from PIL import Image
import json, sys, csv
# Positions are proportional to the uncropped source frame. Each pair is the same material and lighting context.
areas={
'events':[
('hood',.48,.314,.50,.292),('shutter',.49,.397,.48,.430),('left opening',.215,.50,.080,.49),('right opening',.806,.50,.929,.493),
('poster stock',.306,.441,.300,.435),('base tile',.665,.671,.679,.705),('road',.36,.844,.33,.839),('upper wall',.455,.073,.383,.085)],
'team':[
('mural background',.609,.401,.240,.380),('ochre letter',.690,.547,.467,.651),('shaded plaster',.422,.207,.143,.345),('foreground road',.635,.914,.612,.908),
('dark paint',.648,.490,.392,.538),('tile base',.751,.713,.612,.794),('mural warm face',.721,.445,.596,.422),('under eave',.653,.308,.426,.219)],
'contact':[
('green enamel',.492,.195,.279,.240),('left jamb',.432,.455,.183,.479),('rear panel',.602,.414,.538,.480),('sill',.595,.610,.551,.595),
('base tile',.765,.767,.688,.751),('dry road',.397,.903,.307,.898),('upper shadow',.452,.072,.460,.093),('lit timber',.655,.625,.665,.611)]}
ref=Path(sys.argv[3])
folder=Path(sys.argv[1])
def rgb(p):
 a=np.array(Image.open(p).convert('RGB'),dtype=float)/255
 return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def sample(im,x,y):
 h,w=im.shape[:2];i,j=round(y*h),round(x*w)
 return np.median(im[i-3:i+4,j-3:j+4],axis=(0,1))
def measures(v):
 l,m,s=np.cbrt(np.array([[.41222147,.53633254,.05144599],[.21190350,.68069955,.10739696],[.08830246,.28171884,.62997870]])@v)
 L=.21045426*l+.79361779*m-.00407205*s
 a=1.97799850*l-2.42859221*m+.45059371*s;b=.02590404*l+.78277177*m-.80867577*s
 return [round(float(x),5) for x in [L,np.hypot(a,b),np.degrees(np.arctan2(b,a))]]
rows=[];summ={}
for num,(zone,regs) in enumerate(areas.items(),1):
 target=rgb(ref/f'{num}-Photo-{num}.jpg');live=rgb(folder/f'{zone}-medium.png')
 for idx,(label,x,y,u,v) in enumerate(regs):
  for j,(dx,dy) in enumerate([(0,0),(.004,0),(-.004,0),(0,.006),(0,-.006)]):
   A=sample(target,x+dx,y+dy);B=sample(live,u+dx,v+dy)
   rows.append(dict(zone=zone,material=label,split='validation' if idx in (3,6) else 'train',ref=[x+dx,y+dy],render=[u+dx,v+dy],reference_oklch=measures(A),render_oklch=measures(B),reference_linear=A.tolist(),render_linear=B.tolist()))
 z=[r for r in rows if r['zone']==zone]
 def residuals(split):
  return np.array([np.log2((np.dot(r['reference_linear'],[.2126,.7152,.0722])+.001)/(np.dot(r['render_linear'],[.2126,.7152,.0722])+.001)) for r in z if r['split']==split])
 train=residuals('train'); val=residuals('validation')
 gain=float(np.clip(train.mean(),-.75,.75))
 summ[zone]=dict(fitted_ev=gain,heldout_rmse_before=float(np.sqrt(np.mean(val**2))),heldout_rmse_predicted=float(np.sqrt(np.mean((val-gain)**2))))
Path(sys.argv[2]).write_text(json.dumps(dict(rows=rows,fit=summ),indent=2)); print(summ)
