import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from datajs import upsert
# PIB trimestral (INDEC, Oferta y Demanda Globales, base 2004; valores trimestrales anualizados) y población (INDEC, proyecciones 2010-2040, al 1 de julio)
PIBN = [7006645,8414556,8527629,8963808,9240878,10558208,11116422,11725406,12457790,14431394,15276276,16813783,17484109,21233558,22303884,25212226,24999988,24025362,27536380,32277527,36785110,46340281,47462529,54288414,60345325,78676963,87863364,104354529,122260811,160137437,208506894,284879572,431840978,559535913,637639916,708491237,729698211,835447894,888000914,947812173,977714352,1127339492]
PIBR = [677652,760703,694382,693174,681445,778402,721120,724593,707324,747428,696102,678656,665849,751784,683901,671361,632389,609380,614192,642403,652832,723517,686756,696135,697625,782339,732662,712740,704009,738128,728542,700543,668220,729909,714299,719523,709095,777483,737135,735202,726163,792800]
POB = [43590368,44044811,44494502,44938712,45376763,45808747,46234830,46654581,47067641,47473760,47873268,48266524]
assert len(PIBN) == len(PIBR) == 42
js = lambda a: "[" + ",".join(str(v) for v in a) + "]"
out = f''',
  pibn: {{ id: "4.4_OGP_2004_T_17", nombre: "PIB a precios corrientes (millones de pesos, trimestral anualizado)", fuente: "INDEC", start: "2016-01", f: "T", v: {js(PIBN)} }},
  pibr: {{ id: "4.2_OGP_2004_T_17", nombre: "PIB a precios de 2004 (millones de pesos de 2004, trimestral anualizado)", fuente: "INDEC", start: "2016-01", f: "T", v: {js(PIBR)} }},
  pob: {{ id: "INDEC, Estimaciones y proyecciones de población 2010-2040, cuadro 1", nombre: "Población total del país al 1 de julio (proyección)", fuente: "INDEC", start: "2016", f: "A", v: {js(POB)} }}
'''
upsert(out)
print("ok")
