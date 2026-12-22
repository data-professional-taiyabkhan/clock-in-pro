/* Tiny face tracker: runs the YuNet face detector (75k weights, MIT licence,
 * opencv_zoo) in the browser. ~110 KB of weights, no runtime library.
 * Build: see build.sh. JS side: client/src/lib/face/tracker.ts */
typedef float v4 __attribute__((vector_size(16)));
typedef float v4u __attribute__((vector_size(16), aligned(4)));
#define EXPORT(n) __attribute__((export_name(n)))
#define MAXW 256
#define MAXH 256
#define NW 60000
static float weights[NW] __attribute__((aligned(16)));
static unsigned char rgba[MAXW*MAXH*4];
static float inp[MAXW*MAXH*3];
#define CELLS2 ((MAXW/2)*(MAXH/2))
static float A[CELLS2*16+16] __attribute__((aligned(16)));
static float B[CELLS2*16+16] __attribute__((aligned(16)));
static float P8[(MAXW/8)*(MAXH/8)*64] __attribute__((aligned(16)));
static float P16[(MAXW/16)*(MAXH/16)*64] __attribute__((aligned(16)));
static float P32[(MAXW/32)*(MAXH/32)*64] __attribute__((aligned(16)));
static float zeros[(MAXW/2)*64] __attribute__((aligned(16)));
static float heads[(MAXW/8)*(MAXH/8)*16*2];
static const float *wp;

static inline v4 splat(float f){ return (v4){f,f,f,f}; }
static inline v4 ld(const float*p){ return *(const v4u*)p; }
static inline void st(float*p, v4 v){ *(v4u*)p = v; }
static inline v4 relu(v4 v){ return (v4)((__typeof__(v > v))v & (v > splat(0))); }

/* 1x1 convolution, output channels a multiple of 16 */
static void pw(const float*in,int ic,float*out,int oc,int n){
  const float*W=wp; const float*b=wp+ic*oc; wp=b+oc;
  for(int ob=0;ob<oc;ob+=16){
    const float*Wb=W+ob*ic; const float*x=in; float*o=out+ob;
    const v4 b0=ld(b+ob),b1=ld(b+ob+4),b2=ld(b+ob+8),b3=ld(b+ob+12);
    for(int p=0;p<n;p++,x+=ic,o+=oc){
      v4 a0=b0,a1=b1,a2=b2,a3=b3; const float*w=Wb;
      for(int i=0;i<ic;i++,w+=16){ v4 s=splat(x[i]); a0+=s*ld(w); a1+=s*ld(w+4); a2+=s*ld(w+8); a3+=s*ld(w+12); }
      st(o,a0); st(o+4,a1); st(o+8,a2); st(o+12,a3);
    }
  }
}
/* 1x1 convolution for the small prediction heads */
static void pws(const float*in,int ic,float*out,int oc,int n){
  const float*W=wp; const float*b=wp+ic*oc; wp=b+oc;
  for(int p=0;p<n;p++,in+=ic,out+=oc)
    for(int o=0;o<oc;o++){ v4 a=splat(0); const float*w=W+o*ic; for(int i=0;i<ic;i+=4) a+=ld(in+i)*ld(w+i); out[o]=b[o]+a[0]+a[1]+a[2]+a[3]; }
}
/* depthwise 3x3, padding 1, channels a multiple of 4, then ReLU */
static void dw(const float*in,float*out,int c,int h,int w){
  const float*K=wp; const float*b=wp+9*c; wp=b+c; const int rs=w*c;
  for(int y=0;y<h;y++){
    const float*r0=y?in+(y-1)*rs:zeros,*r1=in+y*rs,*r2=y<h-1?in+(y+1)*rs:zeros; float*o=out+y*rs;
    for(int x=0;x<w;x++,o+=c){
      const int q=x*c, L=x>0, R=x<w-1;
      for(int i=0;i<c;i+=4){
        const float*k=K+i; v4 a=ld(b+i)+ld(r0+q+i)*ld(k+c)+ld(r1+q+i)*ld(k+4*c)+ld(r2+q+i)*ld(k+7*c);
        if(L) a+=ld(r0+q-c+i)*ld(k)+ld(r1+q-c+i)*ld(k+3*c)+ld(r2+q-c+i)*ld(k+6*c);
        if(R) a+=ld(r0+q+c+i)*ld(k+2*c)+ld(r1+q+c+i)*ld(k+5*c)+ld(r2+q+c+i)*ld(k+8*c);
        st(o+i,relu(a));
      }
    }
  }
}
/* depthwise 3x3 for the heads: any channel count, no activation */
static void dws(const float*in,float*out,int c,int h,int w){
  const float*K=wp; const float*b=wp+9*c; wp=b+c;
  for(int y=0;y<h;y++)for(int x=0;x<w;x++)for(int i=0;i<c;i++){
    float a=b[i];
    for(int dy=-1;dy<2;dy++){int yy=y+dy; if(yy<0||yy>=h)continue; for(int dx=-1;dx<2;dx++){int xx=x+dx; if(xx<0||xx>=w)continue; a+=in[(yy*w+xx)*c+i]*K[((dy+1)*3+dx+1)*c+i];}}
    out[(y*w+x)*c+i]=a; }
}

static float scratch[CELLS2*16+16] __attribute__((aligned(16)));
static void unit(const float*in,int ic,float*out,int oc,int h,int w){ pw(in,ic,scratch,oc,h*w); dw(scratch,out,oc,h,w); }
static void pool(const float*in,float*out,int c,int h,int w){
  for(int y=0;y<h/2;y++)for(int x=0;x<w/2;x++){
    const float*a=in+(2*y*w+2*x)*c,*b=a+c,*d=a+w*c,*e=d+c; float*o=out+(y*(w/2)+x)*c;
    for(int i=0;i<c;i++){ float m=a[i]>b[i]?a[i]:b[i]; float n=d[i]>e[i]?d[i]:e[i]; o[i]=m>n?m:n; } }
}
static void upadd(const float*small,const float*big,float*out,int c,int h,int w){
  for(int y=0;y<h;y++)for(int x=0;x<w;x++){ const float*s=small+((y/2)*(w/2)+x/2)*c,*b=big+(y*w+x)*c; float*o=out+(y*w+x)*c; for(int i=0;i<c;i+=4) st(o+i,ld(s+i)+ld(b+i)); }
}
static void conv0(int h,int w){ /* 3x3 stride 2, 3 -> 16, ReLU. Input is BGR 0..255 */
  const float*K=wp; const float*b=wp+9*3*16; wp=b+16; float*o=A;
  for(int y=0;y<h/2;y++)for(int x=0;x<w/2;x++,o+=16){
    v4 a0=ld(b),a1=ld(b+4),a2=ld(b+8),a3=ld(b+12);
    for(int dy=0;dy<3;dy++){int yy=2*y+dy-1; if(yy<0||yy>=h)continue; for(int dx=0;dx<3;dx++){int xx=2*x+dx-1; if(xx<0||xx>=w)continue;
      const float*p=inp+(yy*w+xx)*3; const float*k=K+(dy*3+dx)*48;
      for(int i=0;i<3;i++,k+=16){ v4 s=splat(p[i]); a0+=s*ld(k); a1+=s*ld(k+4); a2+=s*ld(k+8); a3+=s*ld(k+12);} }}
    st(o,relu(a0)); st(o+4,relu(a1)); st(o+8,relu(a2)); st(o+12,relu(a3)); }
}
static float*head(const float*f,int c,int h,int w,float*o){ pws(f,64,scratch,c,h*w); dws(scratch,o,c,h,w); return o+c*h*w; }

EXPORT("weights") float* get_weights(void){ return weights; }
EXPORT("pixels") unsigned char* get_pixels(void){ return rgba; }
/* Runs the network on w x h RGBA pixels (multiples of 32, at most 256).
 * Returns heads in this order: cls8 cls16 cls32 box8 box16 box32 obj8 obj16 obj32 kps8 kps16 kps32 */
EXPORT("run") float* run(int w,int h){
  for(int i=0;i<w*h;i++){ inp[i*3]=rgba[i*4+2]; inp[i*3+1]=rgba[i*4+1]; inp[i*3+2]=rgba[i*4]; }
  wp=weights;
  conv0(h,w); int h2=h/2,w2=w/2;
  unit(A,16,B,16,h2,w2); int h4=h/4,w4=w/4; pool(B,A,16,h2,w2);
  unit(A,16,B,16,h4,w4); unit(B,16,A,32,h4,w4); unit(A,32,B,32,h4,w4); unit(B,32,A,64,h4,w4);
  int h8=h/8,w8=w/8; pool(A,B,64,h4,w4);
  unit(B,64,A,64,h8,w8); unit(A,64,P8,64,h8,w8);
  int h16=h/16,w16=w/16; pool(P8,A,64,h8,w8);
  unit(A,64,B,64,h16,w16); unit(B,64,P16,64,h16,w16);
  int h32=h/32,w32=w/32; pool(P16,A,64,h16,w16);
  unit(A,64,B,64,h32,w32); unit(B,64,A,64,h32,w32); unit(A,64,P32,64,h32,w32);
  upadd(P32,P16,A,64,h16,w16); unit(A,64,P16,64,h16,w16);
  upadd(P16,P8,A,64,h8,w8); unit(A,64,P8,64,h8,w8);
  float*o=heads;
  static const int ch[4]={1,4,1,10};
  for(int k=0;k<4;k++){ o=head(P8,ch[k],h8,w8,o); o=head(P16,ch[k],h16,w16,o); o=head(P32,ch[k],h32,w32,o); }
  return heads;
}
