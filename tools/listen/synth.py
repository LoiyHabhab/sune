import sherpa_onnx as so, numpy as np, sys, os, glob, json
from scipy.signal import resample_poly
part=int(sys.argv[1]); rng=np.random.default_rng(100+part)
# pos / proxies (trained on synthetic voices only, checked on real recordings) / confusable
POS=['next','back','repeat','stop']; PROXY=['six','bed','yes']
NEG='text nest neck left right nice max best rest necks mixed kept fact pack black bake bad bag beat rack that pete repeal retreat receipt reply delete step shop top stock start step clockwise counter top bottom front half turn white yellow red blue green orange corner edge middle cube okay yeah now what the and this wait again one two three four please hello hey nope no'.split()
PHR=['let me look at this side','i think the red one goes there','where is the white corner','hold on a second','can you pass me the water','that was a bit too fast','which way does it turn','the top layer to the left','what are you doing tonight','right side clockwise','front counter clockwise','oh no i dropped it','is it finished yet','we should eat something','turn the whole cube around','the text is too small','i went to the best school','put it on the rack over there']
ms=[]
for d in sorted(glob.glob('dl/t/vits-piper-*')):
    c=json.load(open(glob.glob(d+'/*.onnx.json')[0])); n=c['num_speakers']; o=glob.glob(d+'/*.onnx')[0]
    ms.append((so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(vits=so.OfflineTtsVitsModelConfig(model=o,tokens=d+'/tokens.txt',data_dir=d+'/espeak-ng-data',noise_scale=float(rng.uniform(.5,.9)),noise_scale_w=float(rng.uniform(.6,1.0))),num_threads=1))),n))
W=np.array([.18,.10,.20,.52])[:len(ms)]; W/=W.sum()
order={'l2arctic':0}
out={}
def one(w):
    m,n=ms[rng.choice(len(ms),p=W)]; s=int(rng.integers(n)); 
    a=m.generate(w+rng.choice(['.','!','',',','?'],p=[.4,.2,.2,.1,.1]),sid=s,speed=float(rng.uniform(.8,1.45))); x=np.array(a.samples,'f4')
    if len(x)<2000: return
    x=resample_poly(x,320,441) if a.sample_rate==22050 else resample_poly(x,1,1)
    p=np.abs(x).max(); 
    if p<1e-3: return
    e=np.where(np.convolve(np.abs(x),np.ones(160)/160,'same')>0.03*p)[0]; x=x[max(0,e[0]-80):e[-1]+80]/p
    return (x*20000).astype('i2')
import time; t0=time.time(); jobs=[w for w in POS for _ in range(700)]+[w for w in PROXY for _ in range(350)]+[w for w in NEG for _ in range(22)]+[p for p in PHR for _ in range(18)]
rng.shuffle(jobs)
for w in jobs:
    x=one(str(w)); 
    if x is not None: out.setdefault(str(w),[]).append(x)
    if time.time()-t0>400: break
np.savez(f'syn{part}.npz',**{k:np.array(v,dtype=object) for k,v in out.items()}); print(part,sum(map(len,out.values())),time.time()-t0)
