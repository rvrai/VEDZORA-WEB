import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('cover_check',Path(__file__).with_name('check-cover-rate-namespace.py'))
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
W1='1'*32;W2='2'*32;V='11111111-1111-1111-1111-111111111111'
class Fake:
 def __init__(self):
  self.pages={1:{'result':[{'id':W1,'name':'vedzora-community-staging','deployed_on':'yes'},{'id':W2,'name':'other-test','deployed_on':'yes'}],
                'result_info':{'page':1,'count':2,'total_pages':1,'total_count':2}}}
  self.bind={'vedzora-community-staging':[],'other-test':[]};self.percentage=100
 def get(self,path):
  if path.startswith('/workers/workers?page='):
   return self.pages[int(path.split('=')[1].split('&')[0])]
  if path.endswith('/deployments'):
   return {'result':{'deployments':[{'strategy':'percentage','versions':[{'version_id':V,'percentage':self.percentage}]}]}}
  wid=path.split('/')[3];name='vedzora-community-staging' if wid==W1 else 'other-test'
  return {'result':{'id':V,'bindings':self.bind[name]}}
class Tests(unittest.TestCase):
 def runscan(self,f):
  return mod.scan(f.get,'vedzora-community-staging','1008',150,60)
 def test_free(self): self.assertEqual(self.runscan(Fake()),(2,2))
 def test_redeploy(self):
  f=Fake();f.bind['vedzora-community-staging']=[{'type':'ratelimit','name':'BLOG_COVER_IP_LIMITER','namespace_id':'1008','simple':{'limit':150,'period':60}}]
  self.assertEqual(self.runscan(f),(2,2))
 def test_collision(self):
  f=Fake();f.bind['other-test']=[{'type':'ratelimit','name':'other','namespace_id':'1008','simple':{'limit':10,'period':60}}]
  with self.assertRaises(mod.Collision):self.runscan(f)
 def test_bad_target_collision(self):
  f=Fake();f.bind['vedzora-community-staging']=[{'type':'ratelimit','name':'BLOG_COVER_IP_LIMITER','namespace_id':'1008','simple':{'limit':100,'period':60}}]
  with self.assertRaises(mod.Collision):self.runscan(f)
 def test_incomplete(self):
  f=Fake();f.pages[1]['result_info']['total_count']=3
  with self.assertRaises(mod.Incomplete):self.runscan(f)
 def test_wrong_percentage(self):
  f=Fake();f.percentage=50
  with self.assertRaises(mod.Incomplete):self.runscan(f)
if __name__=='__main__':unittest.main()
