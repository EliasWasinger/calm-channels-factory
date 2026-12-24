# Kaggle GPU job: photoreal scene plates (SDXL) and the exercise person (SDXL + depth from our own 3D pose).
# SDXL and its depth ControlNet: OpenRAIL++-M; VAE fix: MIT. Pinned revisions, safetensors only, no remote code.
import base64, io, json, os, subprocess, sys
CFG = json.loads('__CONFIG__')
OUT = "/kaggle/working/img"
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "diffusers==0.43.0"], check=True)
import torch
from diffusers import AutoencoderKL, ControlNetModel, StableDiffusionXLControlNetPipeline, StableDiffusionXLPipeline
from PIL import Image
os.makedirs(OUT, exist_ok=True)
fp = dict(torch_dtype=torch.float16, use_safetensors=True)
vae = AutoencoderKL.from_pretrained("madebyollin/sdxl-vae-fp16-fix", revision="207b116dae70ace3637169f1ddd2434b91b3a8cd", **fp)
base = dict(revision="462165984030d82259a11f4367a4eed129e94a7b", variant="fp16", vae=vae, **fp)
pipe = StableDiffusionXLPipeline.from_pretrained("stabilityai/stable-diffusion-xl-base-1.0", **base)
pipe.enable_model_cpu_offload()
thumbs = []
def keep(im, name):
    im.save(f"{OUT}/{name}.jpg", quality=95); t = im.copy(); t.thumbnail((448, 256)); thumbs.append((name, t)); print("[img]", name, flush=True)
gen = lambda s: torch.Generator("cpu").manual_seed(s)
for k, v in CFG["scenes"].items():
    for s in range(4):
        keep(pipe(f"{v}, {CFG['style']}", negative_prompt=CFG["negative"], width=1344, height=768, num_inference_steps=34, guidance_scale=6.0, generator=gen(500 + s)).images[0], f"{k}_{s}")
cn = ControlNetModel.from_pretrained("diffusers/controlnet-depth-sdxl-1.0", revision="17bb97973f29801224cd66f192c5ffacf82648b4", variant="fp16", **fp)
del pipe; torch.cuda.empty_cache()
pc = StableDiffusionXLControlNetPipeline.from_pretrained("stabilityai/stable-diffusion-xl-base-1.0", controlnet=cn, **base)
pc.enable_model_cpu_offload()
for pose, b in CFG["depth"].items():
    d = Image.open(io.BytesIO(base64.b64decode(b))).convert("RGB").resize((1024, 1024), Image.BICUBIC)
    for s in range(6):
        for scale, end in ((0.55, 0.65), (0.75, 0.8)):
            keep(pc(CFG["person"], negative_prompt=CFG["person_negative"], image=d, width=1024, height=1024, num_inference_steps=36, guidance_scale=6.0, controlnet_conditioning_scale=scale, control_guidance_end=end, generator=gen(700 + s)).images[0], f"person_{pose}_{s}_{int(scale*100)}")
W = 6; sheet = Image.new("RGB", (448 * W, 256 * ((len(thumbs) + W - 1) // W)))
for i, (n, t) in enumerate(thumbs): sheet.paste(t, (448 * (i % W), 256 * (i // W)))
sheet.save("/kaggle/working/sheet.jpg", quality=88); print([n for n, _ in thumbs])
