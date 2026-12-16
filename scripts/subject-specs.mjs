/**
 * 主体拟合描述符。
 *
 * 这是"换主体"唯一需要改的地方：加一条记录 + 一个轮廓文件。
 * 拟合器本身（`fit-subject.mjs`）不含任何主体知识。
 *
 * 每条描述符回答四个问题：
 *   1. 形体工厂在哪、怎么构造（headSdfModule / factoryExport / paramsExport）
 *   2. 目标轮廓在哪（contourModule / contourExport）
 *   3. 前视剪影的采样范围（bounds / zMax / zMin）
 *   4. 哪些参数参与拟合、各自的物理区间（space）
 *
 * 为什么 `space` 必须给区间：拟合是无约束的局部搜索，
 * 没有区间它会走到"整个头缩成一个球"这种 IoU 很高但毫无意义的解。
 */

export const SUBJECT_SPECS = {
  tiger: {
    label: '虎首',
    headSdfModule: 'src/subjects/fauna/tiger/headSdf.ts',
    factoryExport: 'createTigerHeadSdf',
    paramsExport: 'TIGER_HEAD_PARAMS',
    contourModule: 'src/subjects/fauna/tiger/contour.ts',
    contourExport: 'TIGER_HEAD_CONTOUR',
    bounds: { minX: -1.12, maxX: 1.12, minY: -1.42, maxY: 1.10 },
    zMax: 1.02,
    zMin: -0.88,
    space: {
      crownY: [0.05, 0.35],
      crownRx: [0.55, 0.86],
      crownRy: [0.48, 0.80],
      cheekX: [0.28, 0.56],
      cheekY: [-0.32, 0.02],
      cheekRx: [0.20, 0.46],
      cheekRy: [0.22, 0.46],
      cheek2X: [0.54, 0.86],
      cheek2Y: [-0.62, -0.28],
      cheek2Rx: [0.14, 0.36],
      cheek2Ry: [0.18, 0.42],
      muzzleY: [-0.36, -0.10],
      muzzleRx: [0.22, 0.44],
      muzzleRy: [0.14, 0.34],
      jawY: [-0.64, -0.36],
      jawRx: [0.14, 0.36],
      jawRy: [0.09, 0.24],
      earX: [0.32, 0.62],
      earY: [0.72, 1.02],
      earRx: [0.11, 0.28],
      earRy: [0.10, 0.30],
      neckY: [-0.92, -0.64],
      neckRx: [0.52, 0.88],
    },
  },
};
