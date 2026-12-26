// oo list out : list lines "file|offset|csize|usize|method"; writes the blocks one after another.
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <string>
#include <fstream>
#include <iostream>
#include <sstream>
#include "oodle2.h"
int main(int c,char**v){std::ifstream l(v[1]);std::ofstream o(v[2],std::ios::binary);std::string s,open;std::ifstream f;while(std::getline(l,s)){std::stringstream q(s);std::string p,a,b,d,m;std::getline(q,p,'|');std::getline(q,a,'|');std::getline(q,b,'|');std::getline(q,d,'|');std::getline(q,m,'|');if(p!=open){f.close();f.clear();f.open(p,std::ios::binary);open=p;}size_t n=strtoull(b.c_str(),0,10),u=strtoull(d.c_str(),0,10);std::vector<char>i(n),r(u+64);f.seekg(strtoull(a.c_str(),0,10));f.read(i.data(),n);if(!f){puts("read failed");return 2;}if(m=="0")o.write(i.data(),u);else{auto g=OodleLZ_Decompress(i.data(),n,r.data(),u,OodleLZ_FuzzSafe_Yes);if((size_t)g!=u){printf("bad block %lld of %zu\n",(long long)g,u);return 3;}o.write(r.data(),u);}}}
