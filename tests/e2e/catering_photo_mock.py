"""Private photo UI and API fixture, isolated loopback only. Real storage rules are tested in PGlite."""
import os,sys,uuid
from urllib.parse import urlparse
from http.server import ThreadingHTTPServer
from catering_mock import CateringMock, EVENT, ITEM
from mock_supabase import profiles

class ProductMock(CateringMock):
    menu=[dict(id=ITEM,name="Testgetränk",category="drink",price_cents=350,available=True,description="",photo_path=None)]
    images={}
    lose_first_create=True
    def allowed(self):
        who=self.me()
        return who and (profiles[who["id"]]["role"]=="admin" or who["email"]=="dealer-test@example.com" or who["email"]=="cat-test@example.com")
    def rpc_inner(self,name,data):
        if name=="catering_get":
            if not self.allowed():return self.send(403,{"code":"42501","message":"forbidden"})
            return self.send(200,dict(enabled=True,wait_minutes=12,photo_supported=True,stands=[] if data.get("p_staff") else [3],menu=self.menu,orders=self.orders))
        if name=="catering_photo_path":
            if not self.allowed():return self.send(403,{"code":"42501","message":"forbidden"})
            row=next((x for x in self.menu if x["id"]==data["p_item"]),None)
            return self.send(200,row["photo_path"] if row and data["p_event"]==EVENT else None)
        if name=="catering_admin_item_v2":
            who=self.me()
            if not who or profiles[who["id"]]["role"]!="admin":return self.send(403,{"message":"forbidden"})
            row=next((x for x in self.menu if x["id"]==(data["p_id"] or data["p_create_id"])),None)
            if row is None:
                row=dict(id=data["p_create_id"],photo_path=None);self.menu.append(row)
            row.update(name=data["p_name"],category=data["p_category"],price_cents=data["p_price"],available=data["p_available"],description=data["p_description"])
            if data["p_photo_action"]=="replace":
                assert data["p_photo_path"] in self.images; row["photo_path"]=data["p_photo_path"]
            elif data["p_photo_action"]=="remove":row["photo_path"]=None
            if not data["p_id"] and type(self).lose_first_create:
                type(self).lose_first_create=False
                return self.send(503,{"message":"simulated response lost after commit"})
            return self.send(200,row["id"])
        return super().rpc_inner(name,data)
    def do_POST(self):
        path=urlparse(self.path).path
        prefix="/storage/v1/object/catering-photos/"
        if path.startswith(prefix):
            who=self.me()
            if not who or profiles[who["id"]]["role"]!="admin":return self.send(403,{"message":"forbidden"})
            data=self.raw_body();ctype=self.headers.get("Content-Type","")
            if ctype.startswith("multipart/form-data"):
                boundary=ctype.split("boundary=",1)[1].strip('"').encode()
                for part in data.split(b"--"+boundary):
                    head,_,content=part.partition(b"\r\n\r\n")
                    if b"image/" in head.lower():data=content.rsplit(b"\r\n",1)[0];break
            key=path.removeprefix(prefix)
            assert data[:2]==b"\xff\xd8" and data[-2:]==b"\xff\xd9"
            if key in self.images:return self.send(409,{"statusCode":"409","error":"Duplicate","message":"Resource already exists"})
            self.images[key]=data
            return self.send(200,{"Key":"catering-photos/"+key,"Id":key})
        return super().do_POST()
    def do_GET(self):
        path=urlparse(self.path).path
        for prefix in ["/storage/v1/object/authenticated/catering-photos/","/storage/v1/object/catering-photos/"]:
            if path.startswith(prefix):
                key=path.removeprefix(prefix)
                data=self.images.get(key)
                if not data or not self.allowed():return self.send(404,{"message":"not found"})
                self.send_response(200);self.cors();self.send_header("Content-Type","image/jpeg");self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data);return
        return super().do_GET()
if __name__=="__main__":ThreadingHTTPServer(("127.0.0.1",int(sys.argv[1])),ProductMock).serve_forever()
