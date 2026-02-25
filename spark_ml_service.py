import sys
import json
from pyspark.sql import SparkSession
from pyspark.ml.regression import RandomForestRegressor, GBTRegressor
from pyspark.ml.feature import VectorAssembler, StandardScaler
from pyspark.ml.evaluation import RegressionEvaluator

def run_research_pipeline(csv_path, algorithm="RandomForest"):
    spark = SparkSession.builder \
        .appName(f"MapML_Research_{algorithm}") \
        .getOrCreate()

    # Load industrial dataset
    df = spark.read.csv(csv_path, header=True, inferSchema=True)
    
    # Feature Engineering
    feature_cols = ["rate_peak", "height", "lat", "lon"]
    assembler = VectorAssembler(inputCols=feature_cols, outputCol="raw_features")
    df_assembled = assembler.transform(df)
    
    scaler = StandardScaler(inputCol="raw_features", outputCol="features")
    df_scaled = scaler.fit(df_assembled).transform(df_assembled)

    # Split data
    train, test = df_scaled.randomSplit([0.8, 0.2], seed=42)

    # Select Algorithm
    if algorithm == "RandomForest":
        model = RandomForestRegressor(featuresCol="features", labelCol="rate_normal")
    elif algorithm == "GradientBoosted":
        model = GBTRegressor(featuresCol="features", labelCol="rate_normal")
    else:
        raise ValueError(f"Unsupported algorithm: {algorithm}")

    # Train
    print(f"Training {algorithm} model...")
    trained_model = model.fit(train)
    
    # Evaluate
    predictions = trained_model.transform(test)
    evaluator = RegressionEvaluator(labelCol="rate_normal", predictionCol="prediction", metricName="rmse")
    rmse = evaluator.evaluate(predictions)
    
    results = {
        "algorithm": algorithm,
        "rmse": rmse,
        "status": "Success",
        "samples_processed": df.count()
    }
    
    print(json.dumps(results))
    spark.stop()

if __name__ == "__main__":
    algo = sys.argv[2] if len(sys.argv) > 2 else "RandomForest"
    run_research_pipeline(sys.argv[1], algo)
