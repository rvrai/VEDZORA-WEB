"""Staging-only read-only account Worker metadata namespace collision check."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import sys
import tomllib
from urllib.parse import quote
from urllib.request import Request, HTTPRedirectHandler, build_opener
from urllib.error import HTTPError, URLError

class Incomplete(Exception):
    pass

class Collision(Exception):
    pass

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise Incomplete("redirect rejected")

def require(condition, label="schema"):
    if not condition:
        raise Incomplete(label)

def api_reader(account, token):
    require(isinstance(account,str) and re.fullmatch(r'[0-9a-f]{32}',account),'configured-account-id')
    require(isinstance(token,str) and bool(token) and '\n' not in token and '\r' not in token,'configured-token')
    prefix='https://api.cloudflare.com/client/v4/accounts/'+account
    opener=build_opener(NoRedirect())
    def get(path):
        require(path.startswith('/workers/') and '://' not in path)
        req=Request(prefix+path,headers={'Authorization':'Bearer '+token,'Accept':'application/json'},method='GET')
        phase='worker-list' if path.startswith('/workers/workers?') else 'deployments' if path.endswith('/deployments') else 'version-metadata'
        try:
            with opener.open(req,timeout=10) as resp:
                require(resp.status==200,phase+'-http-status')
                buf=resp.read(5_000_001)
                require(len(buf)<=5_000_000,phase+'-response-size')
        except HTTPError as e:
            raise Incomplete(phase+'-http-'+str(e.code)) from None
        except (URLError,TimeoutError):
            raise Incomplete(phase+'-connection') from None
        dec=json.loads(buf)
        require(isinstance(dec,dict) and dec.get('success') is True and not dec.get('errors'),phase+'-api-result')
        return dec
    return get

def scan(get, target, ns, limit, period):
    workers={}; seen_names=set(); page=1; total=None; pages=None
    while True:
        require(page<=20)
        rep=get('/workers/workers?page='+str(page)+'&per_page=100')
        items=rep.get('result'); info=rep.get('result_info')
        require(isinstance(items,list) and isinstance(info,dict),'worker-list-schema')
        count,tp,tc=info.get('count'),info.get('total_pages'),info.get('total_count')
        require(type(count) is int and type(tp) is int and type(tc) is int and info.get('page')==page,'worker-list-pagination')
        require(count==len(items) and 1<=tp<=20 and tc>=count)
        if pages is None: pages=tp; total=tc
        require(tp==pages and tc==total)
        for row in items:
            require(isinstance(row,dict) and isinstance(row.get('id'),str) and isinstance(row.get('name'),str))
            wid,name=row['id'],row['name']
            require(re.fullmatch(r'[0-9a-f]{32}',wid) and re.fullmatch(r'[A-Za-z0-9_-]{1,128}',name))
            require(wid not in workers and name not in seen_names)
            workers[wid]=row;seen_names.add(name)
        if page==pages: break
        page+=1
    require(len(workers)==total and target in seen_names,'worker-list-incomplete-or-target-missing')
    checked=0
    for wid,row in workers.items():
        name=row['name']
        rep=get('/workers/scripts/'+quote(name,safe='')+'/deployments')
        dep=rep.get('result',{}).get('deployments')
        require(isinstance(dep,list),'deployment-schema')
        vv=set()
        if dep:
            first=dep[0]
            require(isinstance(first,dict) and first.get('strategy')=='percentage' and isinstance(first.get('versions'),list))
            total_pct=0.0
            for item in first['versions']:
                vid,pct=item.get('version_id'),item.get('percentage')
                require(isinstance(vid,str) and re.fullmatch(r'[0-9a-f-]{36}',vid) and type(pct) in (int,float) and 0<pct<=100)
                require(vid not in vv);vv.add(vid);total_pct+=pct
            require(abs(total_pct-100)<0.001)
        else:
            require(row.get('deployed_on') is None)
        path='/workers/workers/'+wid+'/versions/'
        latest=get(path+'latest').get('result')
        require(isinstance(latest,dict) and isinstance(latest.get('id'),str))
        versions=[latest]; vv.discard(latest['id'])
        for vid in sorted(vv):
            detail=get(path+vid).get('result')
            require(isinstance(detail,dict) and detail.get('id')==vid)
            versions.append(detail)
        for detail in versions:
            bindings=detail.get('bindings')
            require(isinstance(bindings,list),'version-binding-schema')
            checked+=1
            for binding in bindings:
                require(isinstance(binding,dict) and isinstance(binding.get('type'),str))
                if binding['type']!='ratelimit': continue
                bid=binding.get('namespace_id')
                require(isinstance(bid,str) and re.fullmatch(r'[0-9]+',bid))
                if int(bid)!=int(ns): continue
                expected=(name==target and binding.get('name')=='BLOG_COVER_IP_LIMITER'
                          and binding.get('simple')=={'limit':limit,'period':period})
                if not expected: raise Collision("candidate namespace shared")
    return len(workers),checked

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--config',required=True,type=Path)
    a=p.parse_args()
    try:
        cfg=tomllib.loads(a.config.read_text())
        require(cfg.get('name')=='vedzora-community-staging')
        matches=[b for b in cfg.get('ratelimits',[]) if b.get('name')=='BLOG_COVER_IP_LIMITER']
        require(len(matches)==1 and matches[0].get('namespace_id')=='1008' and matches[0].get('simple')=={'limit':150,'period':60})
        get=api_reader(os.environ.get('CLOUDFLARE_ACCOUNT_ID'),os.environ.get('CLOUDFLARE_API_TOKEN'))
        workers,versions=scan(get,'vedzora-community-staging','1008',150,60)
        print(f'COVER_NAMESPACE_POINT_IN_TIME_PASS workers={workers} versions={versions} namespace=1008')
    except Collision:
        print('COVER_NAMESPACE_COLLISION namespace=1008; deployment held')
        return 1
    except Incomplete as e:
        # Only local, fixed-schema labels/HTTP status codes. No remote error text.
        label=str(e); label=label if re.fullmatch(r'[a-z0-9-]{1,80}',label) else 'schema'
        print('COVER_NAMESPACE_CHECK_INCOMPLETE namespace=1008 reason='+label+'; deployment held')
        return 1
    except Exception:
        # Do not print response data, account metadata, credentials or exception details.
        print('COVER_NAMESPACE_CHECK_INCOMPLETE namespace=1008; deployment held')
        return 1
    return 0

if __name__=='__main__':
    sys.exit(main())
