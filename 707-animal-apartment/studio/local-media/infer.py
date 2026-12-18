import torch,sys,time,gc,json,subprocess
from PIL import Image
import numpy as np
from safetensors.torch import load_file
from diffusers import AutoencoderKLLTXVideo,LTXVideoTransformer3DModel
from diffusers.loaders.single_file_utils import convert_ltx_transformer_checkpoint_to_diffusers,convert_ltx_vae_checkpoint_to_diffusers
from pathlib import Path
start=time.time()
shot=sys.argv[1]
seed=int(sys.argv[2])
N=int(sys.argv[3])
W,H=288,512
fps=24
F,h,w=(N-1)//8+1,H//32,W//32
assert (N-1)%8==0
torch.set_grad_enabled(False)
torch.manual_seed(seed)
def log(*a):print(round(time.time()-start,2),*a,flush=True)
def load(key,cls,conv):
 with torch.device('meta'):m=cls.from_config(json.load(open(key+'.json')))
 state=conv(load_file('ltxv-2b-0.9.6-distilled-04-25.safetensors'))
 m.load_state_dict(state,assign=True,strict=True)
 return m.eval()
img=Image.open('../visual-test/input/'+shot+'.png').convert('RGB').resize((W,H),Image.Resampling.LANCZOS)
im=torch.tensor(np.array(img)).permute(2,0,1)[None,:,None].float()/127.5-1
vae=load('vae',AutoencoderKLLTXVideo,convert_ltx_vae_checkpoint_to_diffusers)
mean,std=[t.reshape(1,-1,1,1,1).float() for t in (vae.latents_mean,vae.latents_std)]
vae.encoder.float()
first=((vae.encode(im).latent_dist.mode()-mean)/std).flatten(2).transpose(1,2)
del vae
gc.collect()
log('encoded',first.std())
dev='mps'
dt=torch.bfloat16
tr=load('transformer',LTXVideoTransformer3DModel,convert_ltx_transformer_checkpoint_to_diffusers).to(device=dev,dtype=dt)
context=load_file(('original' if seed in (707,708) else shot)+'.safetensors')['embedding'].to(dev,dt)
x=torch.randn(1,F*h*w,128)
x[:,:h*w]=first
steps=[1.,.9937,.9875,.9812,.975,.9094,.725,.4219,0.]
coords=torch.stack(torch.meshgrid((torch.arange(F)*8-7).clamp_min(0)/fps,torch.arange(h).float()*32,torch.arange(w).float()*32,indexing="ij")).reshape(1,3,-1).to(dev) if seed>=710 else None
for s,t in zip(steps,steps[1:]):
 ts=torch.full((1,F*h*w),s*1000,device=dev)
 ts[:,:h*w]=0
 if seed>=709:
  u=min(.15 if seed==709 else .05,s)
  ts[:,:h*w]=u*1000
  x[:,:h*w]=first*(1-u)+torch.randn_like(first)*u
 v=tr(video_coords=coords,hidden_states=x.to(dev,dt),encoder_hidden_states=context,timestep=ts,encoder_attention_mask=torch.ones(context.shape[:2],device=dev,dtype=torch.long),num_frames=F,height=h,width=w,rope_interpolation_scale=(8/fps,32,32),return_dict=False)[0].float().cpu()
 x=(x-s*v)*(1-t)+torch.randn_like(x)*t
 x[:,:h*w]=first
 assert x.isfinite().all()
 log(s,x.std().item())
del tr
gc.collect()
torch.mps.empty_cache()
vae=load('vae',AutoencoderKLLTXVideo,convert_ltx_vae_checkpoint_to_diffusers)
vae.decoder.float()
z=x.transpose(1,2).reshape(1,128,F,h,w)*std+mean
video=vae.decode(z*.975+torch.randn_like(z)*.025,torch.tensor([.05])).sample
assert video.isfinite().all() and video.shape[2]==N
out=Path(f'{shot}-{seed}-{N}')
out.mkdir(exist_ok=True)
for i,frame in enumerate(((video[0].permute(1,2,3,0)+1)*127.5).round().clamp(0,255).byte().numpy()):
 Image.fromarray(frame).save(out/f'{i:03}.png')
subprocess.run(['ffmpeg','-v','error','-y','-framerate',str(fps),'-i',str(out/'%03d.png'),'-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(out)+'.mp4'],check=True)
log('done')
