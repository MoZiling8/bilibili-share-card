import json, sys, unittest
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0,str(Path("plugins/surf/sub/bilibili/src").resolve()))
import helium as h
class Reply:
    def __init__(self,status=200,finish="STOP",retry="0"):
        self.status_code=status
        self.finish=finish
        self.headers={"Retry-After":retry}
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def json(self):return {"error":{"status":"UNAVAILABLE"}}
    def iter_lines(self,chunk_size):
        for txt,finish in [("甲乙丙丁戊",None),("己庚辛壬癸",self.finish)]:
            yield b'data: '+json.dumps({"candidates":[{"content":{"parts":[{"text":"hidden","thought":True},{"text":txt}]},"finishReason":finish}],"usageMetadata":{"totalTokenCount":123}}).encode()
class Test(unittest.TestCase):
    def test_paths(self):
        for responses,status in [([Reply(503),Reply()],"ok"),([Reply(503),Reply(503)],"http503"),([Reply(503,retry="90")],"http503"),([Reply(429)],"http429"),([Reply(finish="MAX_TOKENS")],"incomplete"),([h.requests.Timeout()],"timeout"),([Reply()],"ok")]:
            with patch.object(h.requests,"post",side_effect=responses) as post,patch.object(h.time,"sleep"):
                result=h.request_video({}, "mock")
                self.assertEqual(result["status"],status)
                self.assertEqual(post.call_count,len(responses))
                if status=="ok":self.assertEqual(result["summary"],"甲乙丙丁戊己庚辛壬癸")
                else:self.assertNotIn("summary",result)
if __name__=="__main__":unittest.main()
