"""707 – original little pizzicato and felt-piano score, no sampled music."""
import numpy as np, soundfile as sf
from pathlib import Path
import csv
SR=48000
def make(dest):
    rng=np.random.default_rng(7072)
    bed=np.zeros(123*SR)
    notes=[]
    def play(st,n,v,kind='felt',length=1):
        st+=rng.uniform(-.014,.014)
        hit=int(st*SR)
        f=440*2**((n-69)/12)
        t=np.arange(min(len(bed)-hit,int(4*length*SR)))/SR
        if not len(t): return
        def harm(mult,life,detune=0):
            return np.sin(2*np.pi*(mult*f+detune)*t)*np.exp(-t/(length*life))
        if kind=='bass':
            y=harm(1,.24)+.43*harm(2,.145)+.22*harm(3,.1)+.14*harm(5,.07)
        elif kind=='pluck':
            y=harm(1,.13)+.26*harm(2,.19)+.18*harm(3,.10)+.12*harm(4.002,.095)+.05*harm(7,.05)
        elif kind=='bell':
            y=harm(1,.47)+.23*harm(3.99,.21)+.07*harm(7.27,.12)
        else:
            y=.63*harm(1,.66)+.5*harm(1,.74,.57)+.32*harm(2.001,.54)+.14*harm(3.005,.31)+.067*harm(4.007,.18)
        y+=.022*rng.normal(size=len(t))*np.exp(-t/.012)
        y*=(-np.expm1(-t/(.005 if kind=='felt' else .002)))*np.minimum(1,(len(t)/SR-t)/.05)
        y=y/max(1e-7,abs(y).max())*10**(v/20)
        for gap,amount in [(0,1),(.037,.096),(.078,.068),(.123,.044),(.188,.026)]:
            i=hit+int(SR*gap)
            if i<len(bed):bed[i:i+len(t)]+=amount*y[:len(bed)-i]
        notes.append([round(st,3),n,v,kind,length])
    # Three curious notes, answered by the bass. No continuous drum bed.
    for start,seq in [(3.85,[67,71,76]),(5.26,[67,62]),(10.7,[64,67,73]),(14.1,[66,69,74]),(21.91,[76,74,71,67]),(31.75,[71,67,62]),(43.2,[67,71,74]),(49.94,[74,68]),(54.1,[64,67,73]),(61.7,[67,62])]:
        for k,n in enumerate(seq):play(start+[0,.19,.48,.66][k],n,-29+k*.8,'bell' if k==2 else 'pluck',.96)
    # The investigation. Alternating rising and falling phrases.
    for bar,(bass,upper) in enumerate([(36,[55,64,67]),(40,[55,62,67]),(41,[57,60,64]),(43,[53,59,62]),(45,[55,60,64]),(38,[54,60,64]),(43,[55,59,62]),(36,[52,55,60])]):
        s=12.16+bar*2.45
        play(s,bass,-27,'bass',1.24)
        play(s+1.24,bass+7,-30,'bass',.87)
        for j,k in enumerate([0,2,1,2] if bar%2 else [1,0,2]):
            play(s+[.32,.61,1.51,2.12][j],upper[k],-32+(j==2)*2,'pluck',1.38)
    for s,n in [(37.98,48),(42.2,41),(44.3,43),(46.34,49),(50.1,50),(54.28,46),(56.71,43),(59.4,36)]:
        play(s,n,-28,'bass',1.39)
        play(s+.31,n+12,-32,'pluck')
        play(s+.63,n+19,-32,'pluck')
    # The elevator, passing footsteps, tag and first tail hits carry the scene alone.
    for s,n in [(80.14,62),(80.34,66),(80.7,71),(83.62,55),(84.06,59),(86.31,50)]:
        play(s,n,-31,'pluck',1.2)
    # Reprise the melody at a slower tempo when the cat gives up her cushion.
    for s,chord in [(90.09,[48,55,64,71]),(93.44,[47,55,62,67]),(96.72,[45,52,60,67]),(100.05,[43,50,59,62]),(103.72,[41,48,57,64]),(107.13,[40,48,55,64]),(110.09,[38,45,54,60]),(114.09,[43,50,59,64]),(116.58,[48,55,64,67]),(119.33,[48,55,60,64])]:
        for j,n in enumerate(chord): play(s+[0,.14,.52,.86][j],n,[-30,-33,-30,-32][j],'felt',1.67)
    for s,n in [(93.01,74),(94.15,71),(96.18,67),(100.5,71),(101.05,69),(104.0,67),(104.79,71),(105.94,76),(107.55,74),(109.08,71),(116.23,67),(116.8,71),(117.79,76),(119.4,72)]:
        play(s,n,-29,'felt',1.44)
    bed[-SR*2:]*=np.linspace(1,0,SR*2)
    with (dest/'notes.csv').open('w') as f:
        w=csv.writer(f);w.writerow(['at_s','midi','peak_db','instrument','scale']);w.writerows(sorted(notes))
    sf.write(dest/'music.wav',bed,SR,subtype='PCM_24')
if __name__=='__main__':make(Path('screening'))
