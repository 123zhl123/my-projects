import torch,gguf,sys,time
from transformers import T5Config,T5Tokenizer,T5EncoderModel
from safetensors.torch import save_file
start=time.time()
shot=sys.argv[1]
prompt=open(shot+'.txt').read().strip()
tokens=T5Tokenizer(vocab_file='spiece.model',legacy=True)(prompt,return_tensors='pt')
reader=gguf.GGUFReader('t5-v1_1-xxl-encoder-Q5_K_M.gguf')
with torch.device('meta'): model=T5EncoderModel(T5Config.from_json_file('config.json')).eval()
def name(k):
 for a,b in [('token_embd','shared'),('enc.blk','encoder.block'),('enc.output_norm','encoder.final_layer_norm'),('attn_norm','layer.0.layer_norm'),('attn_rel_b','layer.0.SelfAttention.relative_attention_bias'),('attn_output','layer.0.SelfAttention.o'),('attn_','layer.0.SelfAttention.'),('ffn_norm','layer.1.layer_norm'),('ffn_gate','layer.1.DenseReluDense.wi_0'),('ffn_up','layer.1.DenseReluDense.wi_1'),('ffn_down','layer.1.DenseReluDense.wo')]:k=k.replace(a,b)
 return k
weights={name(t.name):t for t in reader.tensors}
print(list(weights)[:15],flush=True)
# CPU layer streaming via module hooks
def load(m,args):
 k=m.key
 t=weights[k]
 v=torch.from_numpy(gguf.quants.dequantize(t.data,t.tensor_type).copy()).float()
 assert v.shape==m.weight.shape,(v.shape,m.weight.shape,k)
 m.weight=torch.nn.Parameter(v,requires_grad=False)
def clear(m,args,result):m.weight=torch.nn.Parameter(torch.empty_like(m.weight,device='meta'),requires_grad=False)
for k,m in model.named_modules():
 if hasattr(m,'weight'):
  m.key=k+'.weight'
  assert m.key in weights,m.key
  m.register_forward_pre_hook(load)
  m.register_forward_hook(clear)
with torch.no_grad():
 x=model(**tokens).last_hidden_state
 assert x.isfinite().all()
 save_file({'embedding':x},shot+'.safetensors')
 print(x.shape,x.std(),time.time()-start)
