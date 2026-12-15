"""PINN для поля доступности вокруг одного места.
Уравнение: u - L^2 * (u'' + u'/r) = exp(-r^2 / 2s^2), u -> 0 при r -> inf. Длина r в единицах L.
Уравнение линейно, поэтому поле города = сумма таких решений по всем проверенным местам."""
import torch,numpy as np,json,time
from scipy.linalg import solve_banded
torch.set_default_dtype(torch.float64); torch.set_num_threads(1); S=0.5; R=8.0
def fd(n):                                   # эталон: конечные разности, проверяется сгущением сетки
    r=(np.arange(n)+.5)*R/n; h=R/n; rp,rm=(r+h/2)/r/h**2,(r-h/2)/r/h**2
    d=1+rp+rm; lo=-rm; up=-rp; d[-1]+=rp[-1]
    ab=np.zeros((3,n)); ab[0,1:]=up[:-1]; ab[1]=d; ab[2,:-1]=lo[1:]
    return r,solve_banded((1,1),ab,np.exp(-r**2/2/S**2))
ref=fd(64000); conv={n:float(np.linalg.norm(np.interp(fd(n)[0],*ref)-fd(n)[1])/np.linalg.norm(fd(n)[1])) for n in(250,500,1000,2000)}
class Net(torch.nn.Module):
    def __init__(s,hard,w=16):
        super().__init__(); s.hard=hard; s.a,s.b,s.c=torch.nn.Linear(1,w),torch.nn.Linear(w,w),torch.nn.Linear(w,1)
    def forward(s,r):
        q=torch.sqrt(r*r+.25); z=s.c(torch.tanh(s.b(torch.tanh(s.a(q-2)))))
        return z*torch.exp(-q) if s.hard else z
def res(n,r):
    r=r.requires_grad_(); u=n(r); d=torch.autograd.grad(u.sum(),r,create_graph=True)[0]; dd=torch.autograd.grad(d.sum(),r,create_graph=True)[0]
    return u-dd-d/r-torch.exp(-r**2/2/S**2)
T=torch.linspace(.002,6,1500)[:,None]; U=np.interp(T[:,0].numpy(),*ref)
def run(hard,seed):
    torch.manual_seed(seed); n=Net(hard); t=time.time()
    P=torch.cat([torch.linspace(.01,3,160),torch.linspace(3.05,R,60)])[:,None]
    def loss(): 
        l=(res(n,P.clone())**2).mean(); return l if hard else l+10*(n(torch.tensor([[R]]))**2).mean()
    o=torch.optim.Adam(n.parameters(),5e-3)
    for _ in range(1500): o.zero_grad(); l=loss(); l.backward(); o.step()
    o=torch.optim.LBFGS(n.parameters(),max_iter=1200,tolerance_grad=1e-11,tolerance_change=1e-14,history_size=50,line_search_fn="strong_wolfe")
    def c(): o.zero_grad(); l=loss(); l.backward(); return l
    o.step(c)
    with torch.no_grad(): u=n(T)[:,0].numpy()
    return n,float(np.linalg.norm(u-U)/np.linalg.norm(U)),float((res(n,T.clone())**2).mean()),time.time()-t
out={"fd_convergence":conv}; best=None
for hard,nm in((False,"обычный PINN"),(True,"PINN с жёстким затуханием")):
    L=[run(hard,s) for s in(1,2,3)]; e=[x[1] for x in L]; out[nm]=dict(rel_l2=[float('%.2e'%x) for x in e],mean=float(np.mean(e)),residual_mse=[float('%.1e'%x[2]) for x in L],seconds=round(np.mean([x[3] for x in L]),1),params=sum(p.numel() for p in L[0][0].parameters()))
    if hard: best=min(L,key=lambda x:x[1])[0]
print(json.dumps(out,ensure_ascii=False,indent=1)); json.dump(out,open('pinn_metrics.json','w'),ensure_ascii=False,indent=1)
f=lambda t:[float('%.6g'%x) for x in t.detach().flatten()]
W=dict(a=f(best.a.weight),ab=f(best.a.bias),b=f(best.b.weight),bb=f(best.b.bias),c=f(best.c.weight),cb=f(best.c.bias)); json.dump(W,open('w.json','w'))
with torch.no_grad(): print('u(0)=',float(best(torch.tensor([[0.]]))),'min',float(best(T).min()),[round(float(best(torch.tensor([[x]]))),4) for x in(0.,.5,1.,2.,3.,5.)],[round(float(np.interp(x,*ref)),4) for x in(0.,.5,1.,2.,3.,5.)])
