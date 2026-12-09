def check_b(a, b):
  if (a - b) == (b - a):
    return 1
  else:
    return 0

def main():
  with IO:
    * <- IO/print("Result: 1\n")
    return wrap(check_b(3, 1))
