# YuNet (MIT, opencv_zoo face_detection_yunet_2023mar) -> flat weights for facetrack.c
import onnx, numpy as np
from onnx import numpy_helper
m=onnx.load('../models/yunet_dyn.onnx')
W={i.name:numpy_helper.to_array(i) for i in m.graph.initializer}
out=[]
for n in m.graph.node:
    if n.op_type!='Conv': continue
    w=W[n.input[1]].astype(np.float32); b=W[n.input[2]].astype(np.float32)
    oc,ic,k,_=w.shape
    if k==1 and oc%16==0:                      # [oblock][in][16]
        t=w[:,:,0,0]; ww=np.concatenate([t[o:o+16].T.ravel() for o in range(0,oc,16)])
    elif k==1: ww=w[:,:,0,0].ravel()           # [out][in]
    elif ic==1: ww=np.transpose(w[:,0],(1,2,0)).ravel()   # [3][3][ch]
    else: ww=np.transpose(w,(2,3,1,0)).ravel()            # [3][3][in][out]
    out+= [ww,b]
f=np.concatenate(out).astype('<f4'); f.tofile('yunet.f32'); f.astype('<f2').tofile('yunet.f16')
print(f.size,'weights,',f.size*2,'bytes as f16')
