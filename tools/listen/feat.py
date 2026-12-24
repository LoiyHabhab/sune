import numpy as np
SR,N,H,M=16000,400,160,40
def bank():
    mel=lambda f:2595*np.log10(1+f/700); inv=lambda m:700*(10**(m/2595)-1)
    p=inv(np.linspace(mel(60),mel(7600),M+2)); f=np.arange(257)*SR/512; B=np.zeros((M,257))
    for i in range(M): B[i]=np.maximum(0,np.minimum((f-p[i])/(p[i+1]-p[i]),(p[i+2]-f)/(p[i+2]-p[i+1])))
    return B.astype('f4')
BANK=bank(); WIN=(0.5-0.5*np.cos(2*np.pi*np.arange(N)/N)).astype('f4')
def logmel(x):  # x float in [-1,1]; (..., samples) -> (..., frames, 40)
    n=1+(x.shape[-1]-N)//H; i=np.arange(N)[None]+H*np.arange(n)[:,None]
    P=np.abs(np.fft.rfft(x[...,i]*WIN,512))**2
    return (np.log(P@BANK.T+1e-6)/4).astype('f4')
