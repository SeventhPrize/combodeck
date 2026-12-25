These lines become a text box. The table, the code and the theorem below become their own objects.

| Optimizer | Accuracy | Loss |
|:----------|---------:|-----:|
| SGD       | 88.2     | 0.341 |
| Adam      | 91.3     | 0.287 |

```python
def sgd_step(w, grad, lr=0.1):
    return w - lr * grad
```

> [!theorem] Convergence
> If $f$ is convex and $L$-smooth, gradient descent with step $1/L$ reaches $f(x_k) - f^\star \le L\|x_0 - x^\star\|^2 / (2k)$.
