import sys,pickle,struct,numpy as np
p,s=pickle.load(open(sys.argv[1],'rb')); out=open(sys.argv[2],'wb'); n=p['ob'].shape[0]; keep=[0,1,2,3,4]+list(range(5,n))
def tab(a): a=np.asarray(a,'f8').ravel(); m=np.abs(a).max()+1e-12; out.write(struct.pack('<f',m)); out.write(np.round(a/m*32767).astype('<i2').tobytes())
def fold(w,b,st): g=np.asarray(b['g'])/np.sqrt(np.asarray(st['v'])+1e-5); return np.asarray(w)*g, np.asarray(b['b'])-np.asarray(st['m'])*g
out.write(struct.pack('<I',n))
w,b=fold(p['in'],p['ibn'],s['ibn']); tab(w); tab(b)
for q,t in zip(p['blk'],s['blk']):
    w,b=fold(q['dw'],q['b1'],t['b1']); tab(w); tab(b); w,b=fold(q['pw'],q['b2'],t['b2']); tab(w); tab(b)
tab(p['out']); tab(p['ob']); out.close()
