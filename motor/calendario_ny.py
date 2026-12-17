"""Calendario ordinario NYSE; no contempla cierres extraordinarios."""
import datetime as dt
from zoneinfo import ZoneInfo

def nth(y,m,w,n):
    d=dt.date(y,m,1);return d+dt.timedelta(days=(w-d.weekday())%7+7*(n-1))
def last(y,m,w):
    d=dt.date(y,m+1,1)-dt.timedelta(days=1);return d-dt.timedelta(days=(d.weekday()-w)%7)
def observado(d):
    return d+dt.timedelta(days=-1 if d.weekday()==5 else 1 if d.weekday()==6 else 0)
def pascua(y):
    a=y%19;b,c=divmod(y,100);d,e=divmod(b,4);f=(b+8)//25;g=(b-f+1)//3;h=(19*a+b-d-g+15)%30;i,k=divmod(c,4);l=(32+2*e+2*i-h-k)%7;m=(a+11*h+22*l)//451;mes,dia=divmod(h+l-7*m+114,31);return dt.date(y,mes,dia+1)
def habil(d):
    y=d.year
    fest={dt.date(y,1,1) if dt.date(y,1,1).weekday()!=6 else dt.date(y,1,2),nth(y,1,0,3),nth(y,2,0,3),pascua(y)-dt.timedelta(days=2),last(y,5,0),observado(dt.date(y,7,4)),nth(y,9,0,1),nth(y,11,3,4),observado(dt.date(y,12,25))}
    if y>=2022:fest.add(observado(dt.date(y,6,19)))
    return d.weekday()<5 and d not in fest
def poscierre(ahora):
    ba=ZoneInfo('America/Argentina/Buenos_Aires');ny=ZoneInfo('America/New_York')
    t=(ahora.replace(tzinfo=ba) if ahora.tzinfo is None else ahora).astimezone(ny)
    return t.date() if habil(t.date()) and t.time()>=dt.time(16,30) else None
