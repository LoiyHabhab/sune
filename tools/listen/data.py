import numpy as np, glob, soundfile as sf, os
from scipy.signal import fftconvolve, butter, sosfilt
from feat import *
CL=['next','back','repeat','stop','six','bed','yes']   # last three: proxies
def load_syn():
    D={}
    for f in sorted(glob.glob('syn?.npz')):
        z=np.load(f,allow_pickle=True)
        for k in z.files: D.setdefault(k,[]).extend(list(z[k]))
    return D
def load_sc(words,part,cap,seed=0):
    val=set(open('sc/validation_list.txt').read().split()); te=set(open('sc/testing_list.txt').read().split()); R={}; rng=np.random.default_rng(seed)
    for w in words:
        fs=[f'{w}/{os.path.basename(p)}' for p in sorted(glob.glob(f'sc/{w}/*.wav'))]
        fs=[f for f in fs if (part=='test')==(f in te) and (part=='test' or f not in val)]; rng.shuffle(fs); R[w]=[sf.read('sc/'+f,dtype='int16')[0] for f in fs[:cap]]
    return R
def trim(x):
    e=np.convolve(np.abs(x.astype('f4')),np.ones(320)/320,'same'); k=np.where(e>max(.12*e.max(),1.5*np.percentile(e,15)))[0]
    return x[max(0,k[0]-160):k[-1]+160] if len(k)>800 else x
class Mixer:
    def __init__(s,pos,neg,phr,bg,seed): s.pos,s.neg,s.phr,s.bg=pos,neg,phr,bg; s.r=np.random.default_rng(seed); s.keys=[k for k in pos if len(pos[k])]
    def ir(s):
        r=s.r; n=int(r.uniform(.05,.5)*SR); h=r.normal(0,1,n)*np.exp(-np.arange(n)/(n/r.uniform(4,8))); h*=r.uniform(.02,.35)/np.sqrt((h**2).sum()+1e-9); h[0]=1; return h.astype('f4')
    def stream(s,sec=4.0,words=None):
        r=s.r; L=int(sec*SR); x=np.zeros(L+SR,'f4'); lab=np.zeros((L//320),'i4'); ign=np.zeros(L//320,'f4'); t=int(r.uniform(0,.8)*SR); g0=10**(r.uniform(-14,0)/20); fast=r.random()<.45; rep=r.choice(s.keys) if fast and r.random()<.6 else None
        while t<L-2000:
            u=r.random()
            if u<.62 or rep: k=str(rep or r.choice(s.keys,p=s.p)); a=s.pos[k][r.integers(len(s.pos[k]))]; c=CL.index(k)+1
            elif u<.93: k=s.nk[r.integers(len(s.nk))]; a=s.neg[k][r.integers(len(s.neg[k]))]; c=0
            else: k=s.pk[r.integers(len(s.pk))]; a=s.phr[k][r.integers(len(s.phr[k]))]; c=0
            a=a.astype('f4')/32768
            if len(a)<1600: continue
            if r.random()<.5:
                q=r.uniform(.88,1.14); m=int(len(a)/q); a=np.interp(np.arange(m)*q,np.arange(len(a)),a).astype('f4')
            a=a/(np.abs(a).max()+1e-4)*g0*10**(r.uniform(-5,2)/20); e=min(t+len(a),len(x)); x[t:e]+=a[:e-t]
            if c:
                f=(t+len(a))//320; lab[max(0,f-3):f+5]=c; ign[max(0,f-7):max(0,f-3)]=1; ign[f+5:f+7]=1
            t+=len(a)+int((r.uniform(.03,.35) if fast else r.uniform(.15,1.4))*SR)
        x=x[:L]
        if r.random()<.65: x=fftconvolve(x,s.ir())[:L]
        if r.random()<.6:
            lo=r.uniform(60,350); hi=r.uniform(3200,7600); x=sosfilt(butter(r.integers(1,4),[lo,hi],'band',fs=SR,output='sos'),x)
        if r.random()<.12: x=np.tanh(x*r.uniform(2,6))/3
        b=s.bg[r.integers(len(s.bg))]; o=r.integers(0,len(b)-L); n=b[o:o+L]; n=n/(n.std()+1e-6)
        lv=10**(r.uniform(-62,-26)/20)*(1 if r.random()<.8 else 1.8); x=x+n*lv*.6+r.normal(0,10**(r.uniform(-75,-42)/20),L)
        if r.random()<.35: # clacks, taps
            for _ in range(r.integers(1,14)):
                i=r.integers(0,L-3000); m=r.integers(200,3000); w=r.normal(0,1,m)*np.exp(-np.arange(m)/r.uniform(20,300)); w=np.convolve(w,np.ones(int(r.integers(1,5)))/2,'same'); x[i:i+m]+=w*10**(r.uniform(-34,-6)/20)
        x=np.clip(x*10**(r.uniform(-6,6)/20),-1,1).astype('f4')
        return x,lab,ign
    def prep(s,weights): p=np.array([weights.get(k,1.) for k in s.keys]); s.p=p/p.sum(); s.nk=list(s.neg); s.pk=list(s.phr); return s
def noises():
    return [sf.read(f,dtype='float32')[0] for f in sorted(glob.glob('sc/_background_noise_/*.wav'))]
